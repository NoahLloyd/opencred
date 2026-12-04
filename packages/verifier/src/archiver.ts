import { createHash } from "node:crypto";
import { systemClock, type VerifierClock } from "./clock.js";
import { archiveRefusal, extractPageText, isXUrl, TextExtractionError } from "./extract.js";
import type { PageFetcher } from "./fetcher.js";
import type { ArchiveRecord, ArchiveSnapshot, ArchiveStore } from "./store.js";
import { hostMatches, type SnapshotRequester } from "./wayback.js";

/** By default an archive younger than this is reused instead of fetching the page again. */
export const DEFAULT_ARCHIVE_REUSE_MS = 24 * 60 * 60 * 1000;
/** Wayback requests per archived page, the first included; after the last failure the snapshot stays failed. */
export const DEFAULT_SNAPSHOT_MAX_ATTEMPTS = 3;
/** A request still pending after this long is taken to have been lost (for example in a restart) and counts as a failed attempt. */
export const DEFAULT_SNAPSHOT_STALE_MS = 3 * 60 * 60 * 1000;

const SKIP_REASON = "host is on the snapshot skip list";

/**
 * Where an archived page's Wayback snapshot stands: an outcome (`saved`, `skipped`, or `failed` once
 * every attempt has failed), a request still `in_flight`, or `due` for its next attempt (`attempts`
 * made so far).
 */
export type SnapshotProgress =
  | { state: "saved"; archive_url: string }
  | { state: "skipped" }
  | { state: "failed" }
  | { state: "in_flight" }
  | { state: "due"; attempts: number };

export interface ArchivedPage {
  record: ArchiveRecord;
  /** The archived text, exactly as hashed into record.text_sha256. */
  text: string;
  /** True when an earlier archive of the URL was reused rather than fetched now. */
  reused: boolean;
  /**
   * Settles with the record once its Wayback snapshot request has finished and been stored (saved or
   * failed). Never rejects. For a reused archive it is the stored record as it stands.
   */
  snapshot: Promise<ArchiveRecord>;
}

export interface PageArchiverOptions {
  fetcher: PageFetcher;
  store: ArchiveStore;
  /** Wayback Machine client; null to skip snapshot requests. */
  snapshots: SnapshotRequester | null;
  /** Hosts (and their subdomains) never sent to Wayback; their pages are recorded as skipped. */
  snapshotSkipHosts?: readonly string[];
  snapshotMaxAttempts?: number;
  snapshotStaleAfterMs?: number;
  clock?: VerifierClock;
  reuseWithinMs?: number;
}

/**
 * Fetches a cited URL, extracts its text, stores the text under its SHA-256 with an archive record,
 * and requests a Wayback Machine snapshot of the cited URL in the background, so the check never
 * waits for the archive. A stored archive of the same URL younger than reuseWithinMs is reused. Pages on
 * a skip-listed host get no snapshot request; a failed request can be tried again with retrySnapshot,
 * up to snapshotMaxAttempts in all.
 */
export class PageArchiver {
  private readonly fetcher: PageFetcher;
  private readonly store: ArchiveStore;
  private readonly snapshots: SnapshotRequester | null;
  private readonly skipHosts: readonly string[];
  private readonly maxAttempts: number;
  private readonly staleAfterMs: number;
  private readonly clock: VerifierClock;
  private readonly reuseWithinMs: number;

  constructor(options: PageArchiverOptions) {
    this.fetcher = options.fetcher;
    this.store = options.store;
    this.snapshots = options.snapshots;
    this.skipHosts = options.snapshotSkipHosts ?? [];
    this.maxAttempts = options.snapshotMaxAttempts ?? DEFAULT_SNAPSHOT_MAX_ATTEMPTS;
    this.staleAfterMs = options.snapshotStaleAfterMs ?? DEFAULT_SNAPSHOT_STALE_MS;
    this.clock = options.clock ?? systemClock;
    this.reuseWithinMs = options.reuseWithinMs ?? DEFAULT_ARCHIVE_REUSE_MS;
  }

  /**
   * Archives a URL. Throws PageFetchError or TextExtractionError when the page cannot be archived;
   * nothing is stored then, so the caller can try again later. An HTTP 200 answer is not enough: a
   * body with almost no text, a redirect to a sign-in page, or a short page with the wording of a
   * robot check or sign-in wall is a failed attempt (see archiveRefusal), never a document's text.
   * From an X (Twitter) status page only the main post is archived, and the record says so.
   */
  async archive(url: string): Promise<ArchivedPage> {
    const reused = await this.reusable(url);
    if (reused) return reused;

    const page = await this.fetcher.fetch(url);
    const extracted = await extractPageText(page.body, page.contentType, page.finalUrl);
    const refusal = archiveRefusal(extracted, { url, finalUrl: page.finalUrl });
    if (refusal) throw new TextExtractionError(refusal.code, refusal.message);
    const textSha256 = await this.store.putText(extracted.text);
    const fetchedAt = this.clock.now().toISOString();
    const record: ArchiveRecord = {
      id: `ar_${createHash("sha256").update(`${url}\n${fetchedAt}\n${textSha256}`).digest("hex").slice(0, 24)}`,
      url,
      final_url: page.finalUrl,
      redirect_chain: page.redirectChain,
      fetched_at: fetchedAt,
      http_status: page.status,
      content_type: page.contentType,
      format: extracted.format,
      byte_length: page.body.length,
      title: extracted.title,
      text_sha256: textSha256,
      ...(extracted.text_scope ? { text_scope: extracted.text_scope } : {}),
      ...(extracted.text_truncated ? { text_truncated: true as const } : {}),
      snapshot: this.skipsSnapshot(url)
        ? { status: "skipped", reason: SKIP_REASON }
        : this.snapshots
          ? { status: "pending", requested_at: fetchedAt, attempt: 1 }
          : { status: "not_requested" },
    };
    await this.store.putRecord(record);
    return { record, text: extracted.text, reused: false, snapshot: this.requestSnapshot(record) };
  }

  private async reusable(url: string): Promise<ArchivedPage | null> {
    const record = await this.store.latestRecordForUrl(url);
    if (!record) return null;
    const age = this.clock.now().getTime() - Date.parse(record.fetched_at);
    if (!(age >= 0 && age < this.reuseWithinMs)) return null;
    // An X page archived before only the main post was kept holds the whole page: fetch it again.
    if ((isXUrl(record.final_url) || isXUrl(record.url)) && record.text_scope !== "main_post") return null;
    const text = await this.store.getText(record.text_sha256);
    if (text === null) return null;
    // A stored text that would be refused today (for example an archived robot check) is not reused.
    if (archiveRefusal({ format: record.format, text, title: record.title, text_scope: record.text_scope }, { url: record.url, finalUrl: record.final_url })) return null;
    return { record, text, reused: true, snapshot: Promise.resolve(record) };
  }

  /** True when the URL's host is on the snapshot skip list. */
  skipsSnapshot(url: string): boolean {
    return hostMatches(url, this.skipHosts);
  }

  /** Where a stored record's snapshot stands; see SnapshotProgress. */
  snapshotProgress(record: ArchiveRecord): SnapshotProgress {
    const snapshot = record.snapshot;
    if (snapshot.status === "saved") return { state: "saved", archive_url: snapshot.archive_url };
    if (snapshot.status === "skipped") return { state: "skipped" };
    if (snapshot.status === "not_requested") return { state: "due", attempts: 0 };
    const attempts = snapshot.attempt ?? 1;
    const age = this.clock.now().getTime() - Date.parse(snapshot.requested_at);
    if (snapshot.status === "pending" && !(age >= this.staleAfterMs)) return { state: "in_flight" };
    return attempts >= this.maxAttempts ? { state: "failed" } : { state: "due", attempts };
  }

  /**
   * Starts the next snapshot attempt for a stored record whose progress is `due`, and settles with the
   * record once the outcome is stored. A skip-listed host is stored as skipped with no request. Any
   * other record, or an archiver without a Wayback client, is returned as it is.
   */
  async retrySnapshot(record: ArchiveRecord): Promise<ArchiveRecord> {
    const progress = this.snapshotProgress(record);
    if (progress.state !== "due") return record;
    if (this.skipsSnapshot(record.url)) return this.storeSnapshot(record, { status: "skipped", reason: SKIP_REASON });
    if (!this.snapshots) return record;
    const pending = await this.storeSnapshot(record, { status: "pending", requested_at: this.clock.now().toISOString(), attempt: progress.attempts + 1 });
    return pending === record ? record : this.requestSnapshot(pending);
  }

  /** Stores the record with a new snapshot state; on a store error returns the record unchanged. */
  private async storeSnapshot(record: ArchiveRecord, snapshot: ArchiveSnapshot): Promise<ArchiveRecord> {
    const updated: ArchiveRecord = { ...record, snapshot };
    try {
      await this.store.putRecord(updated);
      return updated;
    } catch {
      return record;
    }
  }

  private async requestSnapshot(record: ArchiveRecord): Promise<ArchiveRecord> {
    if (!this.snapshots || record.snapshot.status !== "pending") return record;
    const { requested_at: requestedAt, attempt } = record.snapshot;
    const outcome = await this.snapshots
      .requestSnapshot(record.url)
      .catch((error: unknown) => ({ status: "failed" as const, error: `snapshot request threw: ${(error as Error).message}` }));
    const completedAt = this.clock.now().toISOString();
    const updated: ArchiveRecord = {
      ...record,
      snapshot:
        outcome.status === "saved"
          ? { status: "saved", requested_at: requestedAt, completed_at: completedAt, archive_url: outcome.archive_url, attempt }
          : { status: "failed", requested_at: requestedAt, completed_at: completedAt, error: outcome.error, attempt },
    };
    try {
      await this.store.putRecord(updated);
    } catch (error) {
      return { ...record, snapshot: { status: "failed", requested_at: requestedAt, completed_at: completedAt, error: `snapshot result not stored: ${(error as Error).message}`, attempt } };
    }
    return updated;
  }
}
