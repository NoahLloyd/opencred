import { sha256Text, type ArchiveRecord, type ArchiveStore } from "@opencred/verifier";
import { isPlainObject, parseRecord, type RecordShape } from "./records";
import { RecordExistsError, type RecordStore } from "./store";

const SHA256_PATTERN = /^[0-9a-f]{64}$/;

function newer(a: ArchiveRecord, b: ArchiveRecord | null): boolean {
  return b === null || Date.parse(a.fetched_at) >= Date.parse(b.fetched_at);
}

interface UrlIndex {
  url: string;
  record_ids: string[];
}

const ARCHIVE_RECORD: RecordShape<ArchiveRecord> = {
  what: "archive record",
  accepts: (value): value is ArchiveRecord => isPlainObject(value) && typeof value.id === "string" && typeof value.url === "string" && typeof value.fetched_at === "string",
};
const URL_INDEX: RecordShape<UrlIndex> = {
  what: "index of a URL's archive records",
  accepts: (value): value is UrlIndex => isPlainObject(value) && Array.isArray(value.record_ids) && value.record_ids.every((id) => typeof id === "string"),
};

/**
 * The verifier's archive store kept in the contribution API's record store, so archived page text
 * lives beside the records in the file system or Vercel Blob: "archive/texts/<sha256>.txt",
 * "archive/records/<id>.json" and "archive/urls/<sha256 of url>.json" listing record ids per URL.
 * An archive record or index that does not parse (a file cut short by a crash) is reported and
 * treated as absent (parseRecord): the page then counts as not yet archived and is fetched again,
 * which writes a fresh record, instead of every request that touches it failing.
 */
export class RecordStoreArchiveStore implements ArchiveStore {
  constructor(private readonly store: RecordStore) {}

  async putText(text: string): Promise<string> {
    const sha256 = sha256Text(text);
    try {
      await this.store.create("archive/texts/" + sha256 + ".txt", text);
    } catch (error) {
      if (!(error instanceof RecordExistsError)) throw error;
    }
    return sha256;
  }

  async getText(sha256: string): Promise<string | null> {
    if (!SHA256_PATTERN.test(sha256)) return null;
    const text = await this.store.read("archive/texts/" + sha256 + ".txt");
    if (text !== null && sha256Text(text) !== sha256) throw new Error("archived text " + sha256 + " does not match its hash");
    return text;
  }

  async putRecord(record: ArchiveRecord): Promise<void> {
    await this.store.write("archive/records/" + record.id + ".json", JSON.stringify(record, null, 2) + "\n");
    const indexKey = "archive/urls/" + sha256Text(record.url) + ".json";
    const raw = await this.store.read(indexKey);
    const index: UrlIndex = (raw === null ? null : parseRecord(this.store, indexKey, raw, URL_INDEX)) ?? { url: record.url, record_ids: [] };
    if (!index.record_ids.includes(record.id)) {
      index.record_ids.push(record.id);
      await this.store.write(indexKey, JSON.stringify(index, null, 2) + "\n");
    }
  }

  async getRecord(id: string): Promise<ArchiveRecord | null> {
    const key = "archive/records/" + id + ".json";
    const raw = await this.store.read(key);
    return raw === null ? null : parseRecord(this.store, key, raw, ARCHIVE_RECORD);
  }

  async latestRecordForUrl(url: string): Promise<ArchiveRecord | null> {
    const indexKey = "archive/urls/" + sha256Text(url) + ".json";
    const raw = await this.store.read(indexKey);
    const index = raw === null ? null : parseRecord(this.store, indexKey, raw, URL_INDEX);
    if (index === null) return null;
    let latest: ArchiveRecord | null = null;
    for (const id of index.record_ids) {
      const record = await this.getRecord(id);
      if (record && record.url === url && newer(record, latest)) latest = record;
    }
    return latest;
  }
}
