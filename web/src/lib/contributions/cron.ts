import { validateDocument, type Document } from "@opencred/core";
import type { ApiContext, ApiResult } from "./service";
import { runSpotChecks } from "./oversight";
import { loadState } from "./state";

/**
 * How one cron run spends its time. The Railway cron service (web/scripts/run-cron.ts) calls the
 * route hourly and waits up to 10 minutes for the answer; archiving stops starting new pages at
 * archiveBudgetMs, so a run ends well inside that, with room for fetches already running (each is
 * capped at 30 s by the fetcher), for the snapshot-link pass and for the response, and runs never overlap.
 */
export interface PendingWorkOptions {
  /** Most documents to archive in one run. */
  limit: number;
  /** Hosts fetched at the same time; each host's documents are fetched one after another, so the per-host delay still holds. */
  concurrency: number;
  /** No new document starts archiving after this many milliseconds from the start of the run. */
  archiveBudgetMs: number;
  /** The snapshot-link pass stops after this many milliseconds from the start of the run. */
  totalBudgetMs: number;
  /**
   * Wayback snapshot requests per run. Captures are spaced 5 s apart and run in the background after
   * the response; capping them keeps one run's queue (30 x 5 s, plus polling) well inside the hour
   * before the next run. Later pages are archived with no snapshot requested.
   */
  snapshotsPerRun: number;
  /** Lookups at once in the snapshot-link pass. */
  linkConcurrency: number;
}

export const DEFAULT_PENDING_WORK_OPTIONS: PendingWorkOptions = {
  limit: 2000,
  concurrency: 8,
  archiveBudgetMs: 220_000,
  totalBudgetMs: 260_000,
  snapshotsPerRun: 30,
  linkConcurrency: 16,
};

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
 * fetched), and copy finished Wayback snapshots onto archived documents. Pending documents are
 * grouped by host; up to `concurrency` hosts are fetched at once, each host's documents in id order
 * one after another through the shared per-host rate limiter, largest hosts first. No document
 * starts after the archive budget, so the run ends cleanly and the rest wait for the next run.
 */
export async function processPendingWork(context: ApiContext, overrides: Partial<PendingWorkOptions> = {}): Promise<ApiResult> {
  const options = { ...DEFAULT_PENDING_WORK_OPTIONS, ...overrides };
  const startedAt = context.clock.now().getTime();
  const elapsed = () => context.clock.now().getTime() - startedAt;

  const state = await loadState(context.store, await context.seed());
  const documents = [...state.documents.values()].sort((a, b) => compareStrings(a.id, b.id));
  const pending = documents.filter((d) => d.archive_status === "pending");

  const byHost = new Map<string, Document[]>();
  for (const document of pending) {
    const host = hostOf(document.url);
    const list = byHost.get(host) ?? [];
    list.push(document);
    byHost.set(host, list);
  }
  const lanes = [...byHost.entries()].sort((a, b) => b[1].length - a[1].length || compareStrings(a[0], b[0])).map(([, list]) => list);

  const archived: string[] = [];
  const failed: { document_id: string; error: string }[] = [];
  const snapshots: Promise<unknown>[] = [];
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

  await pool(lanes, options.concurrency, stopArchiving, async (lane) => {
    for (const document of lane) {
      if (stopArchiving()) return;
      started += 1;
      const withSnapshot = snapshotsRequested < options.snapshotsPerRun || !context.bulkArchiver;
      if (withSnapshot) snapshotsRequested += 1;
      const archiver = withSnapshot ? context.archiver : context.bulkArchiver!;
      try {
        const page = await archiver.archive(document.url);
        snapshots.push(page.snapshot);
        await saveDocument(context, {
          ...document,
          text_sha256: page.record.text_sha256,
          archive_status: "archived",
          archived_at: page.record.fetched_at,
          archive_url: page.record.snapshot.status === "saved" ? page.record.snapshot.archive_url : null,
        });
        archived.push(document.id);
      } catch (error) {
        failed.push({ document_id: document.id, error: (error as Error).message });
      }
    }
  });
  const archiveSeconds = elapsed() / 1000;
  context.waitUntil(Promise.all(snapshots));

  const linked: string[] = [];
  const toLink = documents.filter((d) => d.archive_status !== "pending" && d.archive_url === null && d.text_sha256);
  let linkChecked = 0;
  await pool(toLink, options.linkConcurrency, () => elapsed() >= options.totalBudgetMs, async (document) => {
    linkChecked += 1;
    const record = await context.archiveStore.latestRecordForUrl(document.url);
    if (record?.snapshot.status !== "saved") return;
    await saveDocument(context, { ...document, archive_url: record.snapshot.archive_url });
    linked.push(document.id);
  });

  const spotChecks = await runSpotChecks(context, state);

  archived.sort(compareStrings);
  failed.sort((a, b) => compareStrings(a.document_id, b.document_id));
  linked.sort(compareStrings);
  return {
    status: 200,
    body: {
      pending_documents: pending.length,
      archived,
      failed,
      remaining: pending.length - archived.length,
      stopped_by: stoppedBy,
      archive_seconds: Math.round(archiveSeconds * 10) / 10,
      snapshot_requests: snapshotsRequested,
      snapshot_links_checked: linkChecked,
      snapshot_links_added: linked,
      spot_checks: spotChecks,
    },
  };
}
