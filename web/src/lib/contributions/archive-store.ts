import { sha256Text, type ArchiveRecord, type ArchiveStore } from "@opencred/verifier";
import { RecordExistsError, type RecordStore } from "./store";

const SHA256_PATTERN = /^[0-9a-f]{64}$/;

function newer(a: ArchiveRecord, b: ArchiveRecord | null): boolean {
  return b === null || Date.parse(a.fetched_at) >= Date.parse(b.fetched_at);
}

/**
 * The verifier's archive store kept in the contribution API's record store, so archived page text
 * lives beside the records in the file system or Vercel Blob: "archive/texts/<sha256>.txt",
 * "archive/records/<id>.json" and "archive/urls/<sha256 of url>.json" listing record ids per URL.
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
    const index = raw === null ? { url: record.url, record_ids: [] as string[] } : (JSON.parse(raw) as { url: string; record_ids: string[] });
    if (!index.record_ids.includes(record.id)) {
      index.record_ids.push(record.id);
      await this.store.write(indexKey, JSON.stringify(index, null, 2) + "\n");
    }
  }

  async getRecord(id: string): Promise<ArchiveRecord | null> {
    const raw = await this.store.read("archive/records/" + id + ".json");
    return raw === null ? null : (JSON.parse(raw) as ArchiveRecord);
  }

  async latestRecordForUrl(url: string): Promise<ArchiveRecord | null> {
    const raw = await this.store.read("archive/urls/" + sha256Text(url) + ".json");
    if (raw === null) return null;
    let latest: ArchiveRecord | null = null;
    for (const id of (JSON.parse(raw) as { record_ids: string[] }).record_ids) {
      const record = await this.getRecord(id);
      if (record && record.url === url && newer(record, latest)) latest = record;
    }
    return latest;
  }
}
