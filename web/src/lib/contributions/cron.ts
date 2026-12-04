import { validateDocument, type Document } from "@opencred/core";
import type { ArchiveRecord, SnapshotProgress } from "@opencred/verifier";
import { afterFailedAttempt, archiveAttemptDue, archiveAttemptsKey, archiveFailureCode, DEFAULT_ARCHIVE_RETRY, loadArchiveAttempts, type ArchiveRetryPolicy } from "./archive-attempts";
import type { ApiContext, ApiResult } from "./service";
import { runSpotChecks } from "./oversight";
import { unreadableRecords } from "./records";
import { loadState } from "./state";

/**
 * How one cron run spends its time. The Railway cron service (web/scripts/run-cron.ts) calls the
 * route hourly and waits up to 10 minutes for the answer; archiving stops starting new pages at
 * archiveBudgetMs, so a run ends well inside that, with room for fetches already running (each is
 * capped at 30 s by the fetcher), for the snapshot pass and for the response, and runs never overlap.
 */
export interface PendingWorkOptions {
  /** Most documents to archive in one run. */
  limit: number;
  /** Hosts fetched at the same time; each host's documents are fetched one after another, so the per-host delay still holds. */
  concurrency: number;
  /** No new document starts archiving after this many milliseconds from the start of the run. */
  archiveBudgetMs: number;
  /** The snapshot pass stops after this many milliseconds from the start of the run. */
  totalBudgetMs: number;
  /**
   * Wayback snapshot requests per run. Captures are spaced 5 s apart and run in the background after
   * the response; capping them keeps one run's queue (30 x 5 s, plus polling) well inside the hour
   * before the next run. Archived documents still without a snapshot outcome wait for later runs,
   * those never attempted first.
   */
  snapshotsPerRun: number;
  /** Lookups at once in the snapshot pass. */
  linkConcurrency: number;
  /** How long a page that failed waits for its next attempt, and after how many failures it is left alone (archive-attempts.ts). */
  archiveRetry: ArchiveRetryPolicy;
}

export const DEFAULT_PENDING_WORK_OPTIONS: PendingWorkOptions = {
  limit: 2000,
  concurrency: 8,
  archiveBudgetMs: 220_000,
  totalBudgetMs: 260_000,
  snapshotsPerRun: 30,
  linkConcurrency: 16,
  archiveRetry: DEFAULT_ARCHIVE_RETRY,
};

/** One document the run tried and could not archive. */
interface ArchiveFailure {
  document_id: string;
  error: string;
  /** The verifier's reason; absent when the failure says nothing about the page, which is then tried again next run. */
  code?: string;
  /** Failed attempts on record, this one included. */
  attempts?: number;
  /** When the next attempt is due; null when the document is now marked not archivable. */
  next_attempt_at?: string | null;
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

async function saveDocument(context: ApiContext, document: Document): Promise<void> {
  const result = validateDocument(document);
  if (!result.valid) throw new Error("document " + document.id + " is not schema-valid: " + result.errors.map((e) => e.path + " " + e.message).join("; "));
  await context.store.write("documents/" + document.id + ".json", json(result.data));
}

/** Runs task over items with at most `width` running at once; each worker stops when shouldStop() is true. */
async function pool<T>(items: readonly T[], width: number, shouldStop: () => boolean, task: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length && !shouldStop()) await task(items[next++]!);
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(width, items.length)) }, worker));
}

/**
 * The cron job: archive documents still pending (imported records and others opencred has not
 * fetched), then take every archived document without a snapshot outcome towards one. Pending
 * documents are grouped by host; up to `concurrency` hosts are fetched at once, each host's documents
 * in id order one after another through the shared per-host rate limiter, largest hosts first. No
 * document starts after the archive budget, so the run ends cleanly and the rest wait for the next
 * run. A page that fails is not tried again every hour: each failure is recorded with its reason, the
 * wait before the next attempt doubles up to a cap, and after a fixed number of failures the document
 * is marked not archivable and left alone (archive-attempts.ts). The snapshot pass records
 * `snapshot_status` (and the link, when saved) once a page's snapshot is saved, skipped or has failed
 * every attempt, and starts up to `snapshotsPerRun` requests for pages that are due one: never
 * requested (archived by the cron job), or failed with attempts left.
 */
export async function processPendingWork(context: ApiContext, overrides: Partial<PendingWorkOptions> = {}): Promise<ApiResult> {
  const options = { ...DEFAULT_PENDING_WORK_OPTIONS, ...overrides };
  const startedAt = context.clock.now().getTime();
  const elapsed = () => context.clock.now().getTime() - startedAt;

  const state = await loadState(context.store, await context.seed());
  const documents = [...state.documents.values()].sort((a, b) => compareStrings(a.id, b.id));
  const current = new Map(documents.map((d) => [d.id, d]));
  const pending = documents.filter((d) => d.archive_status === "pending");

  // Housekeeping first, so it happens even when the run later stops on its time budget.
  const swept = context.store.sweep
    ? await context.store.sweep().catch((error: unknown) => {
        console.error("[opencred] sweeping the record store failed: " + (error as Error).message);
        return { temp_files_removed: 0 };
      })
    : { temp_files_removed: 0 };

  const attempts = await loadArchiveAttempts(context.store);
  const attemptsOf = (document: Document) => {
    const record = attempts.get(document.id);
    return record && record.url === document.url ? record : undefined;
  };
  const startedAtDate = new Date(startedAt);
  const due = pending.filter((d) => archiveAttemptDue(attempts.get(d.id), d, startedAtDate));
  let notArchivable = pending.filter((d) => attemptsOf(d)?.status === "not_archivable").length;
  const waitingToRetry = pending.length - due.length - notArchivable;

  const byHost = new Map<string, Document[]>();
  for (const document of due) {
    const host = hostOf(document.url);
    const list = byHost.get(host) ?? [];
    list.push(document);
    byHost.set(host, list);
  }
  const lanes = [...byHost.entries()].sort((a, b) => b[1].length - a[1].length || compareStrings(a[0], b[0])).map(([, list]) => list);

  const archived: string[] = [];
  const failed: ArchiveFailure[] = [];
  const markedNotArchivable: string[] = [];
  const background: Promise<unknown>[] = [];
  let started = 0;
  let snapshotsRequested = 0;
  let stoppedBy: "done" | "limit" | "time_budget" = "done";
  const stopArchiving = () => {
    if (started >= options.limit) {
      stoppedBy = "limit";
      return true;
    }
    if (elapsed() >= options.archiveBudgetMs) {
      stoppedBy = "time_budget";
      return true;
    }
    return false;
  };

  // Without a bulk archiver every page gets its snapshot request as it is archived, with no cap.
  const pageArchiver = context.bulkArchiver ?? context.archiver;
  await pool(lanes, options.concurrency, stopArchiving, async (lane) => {
    for (const document of lane) {
      if (stopArchiving()) return;
      started += 1;
      try {
        const page = await pageArchiver.archive(document.url);
        if (!page.reused && page.record.snapshot.status === "pending") snapshotsRequested += 1;
        background.push(page.snapshot);
        const updated: Document = {
          ...document,
          text_sha256: page.record.text_sha256,
          archive_status: "archived",
          archived_at: page.record.fetched_at,
          archive_url: null,
        };
        await saveDocument(context, updated);
        current.set(document.id, updated);
        archived.push(document.id);
      } catch (error) {
        const message = (error as Error).message;
        const code = archiveFailureCode(error);
        if (code === null) {
          failed.push({ document_id: document.id, error: message });
          continue;
        }
        const record = afterFailedAttempt(attemptsOf(document), document, { code, message }, context.clock.now(), options.archiveRetry);
        try {
          await context.store.write(archiveAttemptsKey(document.id), json(record));
        } catch (writeError) {
          // The failure could not be recorded, so it is not counted: the page is tried again next run.
          failed.push({ document_id: document.id, error: message + " (and recording the failure failed: " + (writeError as Error).message + ")", code });
          continue;
        }
        attempts.set(document.id, record);
        if (record.status === "not_archivable") {
          notArchivable += 1;
          markedNotArchivable.push(document.id);
        }
        failed.push({ document_id: document.id, error: message, code, attempts: record.attempts, next_attempt_at: record.next_attempt_at });
      }
    }
  });
  const archiveSeconds = elapsed() / 1000;

  const linked: string[] = [];
  const recorded = { saved: 0, skipped: 0, failed: 0 };
  const settle = async (document: Document, progress: SnapshotProgress) => {
    if (progress.state === "saved") {
      await saveDocument(context, { ...document, archive_url: progress.archive_url, snapshot_status: "saved" });
      if (document.archive_url === null) linked.push(document.id);
    } else if (progress.state === "skipped" || progress.state === "failed") {
      await saveDocument(context, { ...document, snapshot_status: progress.state });
    } else return;
    recorded[progress.state] += 1;
  };
  const snapshotsDue: { document: Document; record: ArchiveRecord; attempts: number }[] = [];
  const toCheck = [...current.values()].filter((d) => d.archive_status !== "pending" && d.text_sha256 && d.snapshot_status === undefined);
  let checked = 0;
  await pool(toCheck, options.linkConcurrency, () => elapsed() >= options.totalBudgetMs, async (document) => {
    checked += 1;
    if (document.archive_url !== null) return settle(document, { state: "saved", archive_url: document.archive_url });
    const record = await context.archiveStore.latestRecordForUrl(document.url);
    if (!record) return;
    let progress = context.archiver.snapshotProgress(record);
    if (progress.state === "due" && context.archiver.skipsSnapshot(document.url)) progress = context.archiver.snapshotProgress(await context.archiver.retrySnapshot(record));
    if (progress.state === "due") snapshotsDue.push({ document, record, attempts: progress.attempts });
    else await settle(document, progress);
  });
  snapshotsDue.sort((a, b) => a.attempts - b.attempts || compareStrings(a.document.id, b.document.id));
  const requestedRecords = new Set<string>();
  for (const { record } of snapshotsDue) {
    if (snapshotsRequested >= options.snapshotsPerRun) break;
    if (requestedRecords.has(record.id)) continue;
    requestedRecords.add(record.id);
    snapshotsRequested += 1;
    background.push(context.archiver.retrySnapshot(record));
  }
  context.waitUntil(Promise.all(background));

  const spotChecks = await runSpotChecks(context, state);

  archived.sort(compareStrings);
  failed.sort((a, b) => compareStrings(a.document_id, b.document_id));
  linked.sort(compareStrings);
  markedNotArchivable.sort(compareStrings);
  return {
    status: 200,
    body: {
      pending_documents: pending.length,
      archived,
      failed,
      remaining: pending.length - archived.length,
      // Of those remaining: failed before and not yet due another attempt, and given up on for good.
      waiting_to_retry: waitingToRetry,
      not_archivable: notArchivable,
      marked_not_archivable: markedNotArchivable,
      stopped_by: stoppedBy,
      archive_seconds: Math.round(archiveSeconds * 10) / 10,
      snapshot_requests: snapshotsRequested,
      snapshot_links_checked: checked,
      snapshot_links_added: linked,
      spot_checks: spotChecks,
      snapshot_outcomes_recorded: recorded,
      temp_files_removed: swept.temp_files_removed,
      // Stored records this server instance has skipped because they do not parse; GET /api/maintainer/flags lists them.
      unreadable_records: unreadableRecords(context.store).length,
    },
  };
}
