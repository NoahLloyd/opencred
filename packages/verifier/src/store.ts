import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { ExtractedTextFormat, ExtractedTextScope } from "./extract.js";

/** Lowercase hex SHA-256 of a string's UTF-8 bytes; the hash stored as text_sha256. */
export function sha256Text(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/**
 * Wayback Machine snapshot state of an archived page. `attempt` counts requests for this record, from 1;
 * records written before it was added have none and count as attempt 1. `skipped` means the host is on
 * the snapshot skip list and no request was made.
 */
export type ArchiveSnapshot =
  | { status: "not_requested" }
  | { status: "skipped"; reason: string }
  | { status: "pending"; requested_at: string; attempt?: number }
  | { status: "saved"; requested_at: string; completed_at: string; archive_url: string; attempt?: number }
  | { status: "failed"; requested_at: string; completed_at: string; error: string; attempt?: number };

/** One fetch of one cited URL: where the text came from and how to find it. */
export interface ArchiveRecord {
  id: string;
  /** The URL as cited. */
  url: string;
  /** The URL the text came from after redirects. */
  final_url: string;
  redirect_chain: string[];
  fetched_at: string;
  http_status: number;
  content_type: string | null;
  format: ExtractedTextFormat;
  /** Size of the fetched body after content decoding. */
  byte_length: number;
  title: string | null;
  /** SHA-256 of the extracted text; the key of the text in the store. */
  text_sha256: string;
  /**
   * Present when the archived text is only part of the page. "main_post": the main post of an X
   * (Twitter) status page and nothing else on it. Absent for a whole page, and on records of X pages
   * written before the field existed, whose text is the whole page.
   */
  text_scope?: ExtractedTextScope;
  /** True when the archived text is only the start of the main post (see ExtractedPageText.text_truncated). */
  text_truncated?: true;
  snapshot: ArchiveSnapshot;
}

/**
 * Where archived page text and archive records live. Text is content-addressed by its SHA-256;
 * records are upserted by id. The production store is chosen with the contribution API (5.1).
 */
export interface ArchiveStore {
  putText(text: string): Promise<string>;
  /** The text with this SHA-256, or null when the store does not hold it. */
  getText(sha256: string): Promise<string | null>;
  putRecord(record: ArchiveRecord): Promise<void>;
  getRecord(id: string): Promise<ArchiveRecord | null>;
  /** The most recently fetched record for a cited URL, or null. */
  latestRecordForUrl(url: string): Promise<ArchiveRecord | null>;
}

function newer(a: ArchiveRecord, b: ArchiveRecord | null): boolean {
  return b === null || Date.parse(a.fetched_at) >= Date.parse(b.fetched_at);
}

/** Archive store held in memory; for tests and single-process use. */
export class InMemoryArchiveStore implements ArchiveStore {
  private readonly texts = new Map<string, string>();
  private readonly records = new Map<string, ArchiveRecord>();

  async putText(text: string): Promise<string> {
    const sha256 = sha256Text(text);
    this.texts.set(sha256, text);
    return sha256;
  }

  async getText(sha256: string): Promise<string | null> {
    return this.texts.get(sha256) ?? null;
  }

  async putRecord(record: ArchiveRecord): Promise<void> {
    this.records.set(record.id, structuredClone(record));
  }

  async getRecord(id: string): Promise<ArchiveRecord | null> {
    const record = this.records.get(id);
    return record ? structuredClone(record) : null;
  }

  async latestRecordForUrl(url: string): Promise<ArchiveRecord | null> {
    let latest: ArchiveRecord | null = null;
    for (const record of this.records.values()) if (record.url === url && newer(record, latest)) latest = record;
    return latest ? structuredClone(latest) : null;
  }
}

async function writeAtomic(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  await writeFile(temp, content, "utf8");
  await rename(temp, path);
}

async function readOrNull(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const RECORD_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

/**
 * Archive store on the local file system:
 * `texts/<first two hex>/<sha256>.txt`, `records/<id>.json`, and `urls/<sha256 of url>.json` listing
 * the record ids for each cited URL. Files are written to a temporary name and renamed into place, and
 * text is re-hashed on read so a corrupted file is reported rather than used.
 */
export class FileSystemArchiveStore implements ArchiveStore {
  private urlIndexQueue: Promise<unknown> = Promise.resolve();

  constructor(readonly root: string) {}

  private textPath(sha256: string): string {
    return join(this.root, "texts", sha256.slice(0, 2), `${sha256}.txt`);
  }

  private recordPath(id: string): string {
    if (!RECORD_ID_PATTERN.test(id)) throw new Error(`invalid archive record id: ${id}`);
    return join(this.root, "records", `${id}.json`);
  }

  private urlIndexPath(url: string): string {
    return join(this.root, "urls", `${sha256Text(url)}.json`);
  }

  async putText(text: string): Promise<string> {
    const sha256 = sha256Text(text);
    const path = this.textPath(sha256);
    if ((await readOrNull(path)) === null) await writeAtomic(path, text);
    return sha256;
  }

  async getText(sha256: string): Promise<string | null> {
    if (!SHA256_PATTERN.test(sha256)) return null;
    const text = await readOrNull(this.textPath(sha256));
    if (text === null) return null;
    if (sha256Text(text) !== sha256) throw new Error(`archived text ${sha256} does not match its hash`);
    return text;
  }

  async putRecord(record: ArchiveRecord): Promise<void> {
    await writeAtomic(this.recordPath(record.id), `${JSON.stringify(record, null, 2)}\n`);
    const update = this.urlIndexQueue.then(async () => {
      const path = this.urlIndexPath(record.url);
      const raw = await readOrNull(path);
      const index = raw === null ? { url: record.url, record_ids: [] as string[] } : (JSON.parse(raw) as { url: string; record_ids: string[] });
      if (!index.record_ids.includes(record.id)) {
        index.record_ids.push(record.id);
        await writeAtomic(path, `${JSON.stringify(index, null, 2)}\n`);
      }
    });
    this.urlIndexQueue = update.catch(() => undefined);
    await update;
  }

  async getRecord(id: string): Promise<ArchiveRecord | null> {
    const raw = await readOrNull(this.recordPath(id));
    return raw === null ? null : (JSON.parse(raw) as ArchiveRecord);
  }

  async latestRecordForUrl(url: string): Promise<ArchiveRecord | null> {
    const raw = await readOrNull(this.urlIndexPath(url));
    if (raw === null) return null;
    let latest: ArchiveRecord | null = null;
    for (const id of (JSON.parse(raw) as { record_ids: string[] }).record_ids) {
      const record = await this.getRecord(id);
      if (record && record.url === url && newer(record, latest)) latest = record;
    }
    return latest;
  }
}
