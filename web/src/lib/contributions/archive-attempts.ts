import { isPlainObject, readJsonRecords, type RecordShape } from "./records";
import type { RecordStore } from "./store";

/**
 * What the cron job remembers about a pending document it could not archive, kept beside the
 * documents as "archive-attempts/<document id>.json" so the document record and its schema stay as
 * they are. A page that fails is tried again later and later (the wait doubles, up to a cap), and
 * after a fixed number of failures it is marked not archivable with the last reason and left alone.
 * The mark is a statement about fetching the page, nothing more: the document stays pending and its
 * record is unchanged. A maintainer who wants a page tried again deletes its attempts record.
 */
export interface ArchiveAttempts {
  document_id: string;
  /** The URL that failed. A record for another URL than the document now has is ignored. */
  url: string;
  /** Failed attempts so far. */
  attempts: number;
  first_failed_at: string;
  last_attempt_at: string;
  /** The verifier's reason for the last failure (a PageFetchError or TextExtractionError code) and its message. */
  last_error: { code: string; message: string };
  /** When the cron job may try again; null once the document is marked not archivable. */
  next_attempt_at: string | null;
  status: "retrying" | "not_archivable";
}

export interface ArchiveRetryPolicy {
  /** The wait after the first failure; it doubles with every further failure. */
  baseMs: number;
  /** The longest wait between two attempts. */
  maxMs: number;
  /** The failure after which a document is marked not archivable. */
  maxAttempts: number;
}

/**
 * The first wait is a little under the hour between cron runs, so the first retry is the next run.
 * Waits then run 100 min, 200 min, 400 min and so on up to three days; the tenth failure, about ten
 * days after the first, marks the document not archivable.
 */
export const DEFAULT_ARCHIVE_RETRY: ArchiveRetryPolicy = {
  baseMs: 50 * 60_000,
  maxMs: 3 * 24 * 3_600_000,
  maxAttempts: 10,
};

/** Failures that are a property of the URL itself, so no later attempt can go differently. */
const URL_REFUSALS: ReadonlySet<string> = new Set(["invalid_url", "blocked_scheme", "blocked_credentials", "blocked_port"]);

const ARCHIVE_ATTEMPTS: RecordShape<ArchiveAttempts> = {
  what: "record of archive attempts",
  accepts: (value): value is ArchiveAttempts =>
    isPlainObject(value) &&
    typeof value.document_id === "string" &&
    typeof value.url === "string" &&
    typeof value.attempts === "number" &&
    (value.status === "retrying" || value.status === "not_archivable") &&
    (value.next_attempt_at === null || typeof value.next_attempt_at === "string") &&
    isPlainObject(value.last_error),
};

export function archiveAttemptsKey(documentId: string): string {
  return "archive-attempts/" + documentId + ".json";
}

/** Every attempts record, by document id. */
export async function loadArchiveAttempts(store: RecordStore): Promise<Map<string, ArchiveAttempts>> {
  return new Map((await readJsonRecords(store, "archive-attempts/", ARCHIVE_ATTEMPTS)).map((record) => [record.document_id, record]));
}

/**
 * The verifier's reason code of an archiving failure, or null for an error that carries none. Only
 * failures with a code are counted against a page: anything else (the store refusing a write, a
 * fault in opencred itself) says nothing about the page, so it is reported and tried again next run.
 */
export function archiveFailureCode(error: unknown): string | null {
  if (!(error instanceof Error) || (error.name !== "PageFetchError" && error.name !== "TextExtractionError")) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && code !== "" ? code : null;
}

/** The attempts record after one more failure at `at`. */
export function afterFailedAttempt(
  previous: ArchiveAttempts | undefined,
  document: { id: string; url: string },
  failure: { code: string; message: string },
  at: Date,
  policy: ArchiveRetryPolicy = DEFAULT_ARCHIVE_RETRY,
): ArchiveAttempts {
  const attempts = (previous?.attempts ?? 0) + 1;
  const givenUp = attempts >= policy.maxAttempts || URL_REFUSALS.has(failure.code);
  // Doubling is capped before it is computed, so a large attempt count cannot overflow into Infinity.
  const wait = Math.min(policy.maxMs, policy.baseMs * 2 ** Math.min(attempts - 1, 30));
  return {
    document_id: document.id,
    url: document.url,
    attempts,
    first_failed_at: previous?.first_failed_at ?? at.toISOString(),
    last_attempt_at: at.toISOString(),
    last_error: failure,
    next_attempt_at: givenUp ? null : new Date(at.getTime() + wait).toISOString(),
    status: givenUp ? "not_archivable" : "retrying",
  };
}

/** Whether the cron job should try the document now: no failure on record for its URL, or a retry that has come due. */
export function archiveAttemptDue(record: ArchiveAttempts | undefined, document: { url: string }, at: Date): boolean {
  if (!record || record.url !== document.url) return true;
  if (record.status === "not_archivable" || record.next_attempt_at === null) return false;
  const next = Date.parse(record.next_attempt_at);
  return Number.isNaN(next) || next <= at.getTime();
}
