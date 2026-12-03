import { createHash } from "node:crypto";
import { systemClock, type VerifierClock } from "./clock.js";
import { extractPageText } from "./extract.js";
import type { PageFetcher } from "./fetcher.js";
import type { ArchiveRecord, ArchiveStore } from "./store.js";
import type { SnapshotRequester } from "./wayback.js";

/** By default an archive younger than this is reused instead of fetching the page again. */
export const DEFAULT_ARCHIVE_REUSE_MS = 24 * 60 * 60 * 1000;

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
  clock?: VerifierClock;
  reuseWithinMs?: number;
}

/**
 * Fetches a cited URL, extracts its text, stores the text under its SHA-256 with an archive record,
 * and requests a Wayback Machine snapshot of the cited URL in the background, so the check never
 * waits for the archive. A stored archive of the same URL younger than reuseWithinMs is reused.
 */
export class PageArchiver {
  private readonly fetcher: PageFetcher;
  private readonly store: ArchiveStore;
  private readonly snapshots: SnapshotRequester | null;
  private readonly clock: VerifierClock;
  private readonly reuseWithinMs: number;

  constructor(options: PageArchiverOptions) {
    this.fetcher = options.fetcher;
    this.store = options.store;
    this.snapshots = options.snapshots;
    this.clock = options.clock ?? systemClock;
    this.reuseWithinMs = options.reuseWithinMs ?? DEFAULT_ARCHIVE_REUSE_MS;
  }

  /** Archives a URL. Throws PageFetchError or TextExtractionError when the page cannot be archived. */
  async archive(url: string): Promise<ArchivedPage> {
    const reused = await this.reusable(url);
    if (reused) return reused;

    const page = await this.fetcher.fetch(url);
    const extracted = await extractPageText(page.body, page.contentType);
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
      snapshot: this.snapshots ? { status: "pending", requested_at: fetchedAt } : { status: "not_requested" },
    };
    await this.store.putRecord(record);
    return { record, text: extracted.text, reused: false, snapshot: this.requestSnapshot(record) };
  }

  private async reusable(url: string): Promise<ArchivedPage | null> {
    const record = await this.store.latestRecordForUrl(url);
    if (!record) return null;
    const age = this.clock.now().getTime() - Date.parse(record.fetched_at);
    if (!(age >= 0 && age < this.reuseWithinMs)) return null;
    const text = await this.store.getText(record.text_sha256);
    if (text === null) return null;
    return { record, text, reused: true, snapshot: Promise.resolve(record) };
  }

  private async requestSnapshot(record: ArchiveRecord): Promise<ArchiveRecord> {
    if (!this.snapshots || record.snapshot.status !== "pending") return record;
    const requestedAt = record.snapshot.requested_at;
    const outcome = await this.snapshots
      .requestSnapshot(record.url)
      .catch((error: unknown) => ({ status: "failed" as const, error: `snapshot request threw: ${(error as Error).message}` }));
    const completedAt = this.clock.now().toISOString();
    const updated: ArchiveRecord = {
      ...record,
      snapshot:
        outcome.status === "saved"
          ? { status: "saved", requested_at: requestedAt, completed_at: completedAt, archive_url: outcome.archive_url }
          : { status: "failed", requested_at: requestedAt, completed_at: completedAt, error: outcome.error },
    };
    try {
      await this.store.putRecord(updated);
    } catch (error) {
      return { ...record, snapshot: { status: "failed", requested_at: requestedAt, completed_at: completedAt, error: `snapshot result not stored: ${(error as Error).message}` } };
    }
    return updated;
  }
}
