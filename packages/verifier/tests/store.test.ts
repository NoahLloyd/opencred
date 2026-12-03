import { afterAll, describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileSystemArchiveStore, InMemoryArchiveStore, sha256Text, type ArchiveRecord, type ArchiveStore } from "../src/index.js";

const tempDirs: string[] = [];
afterAll(async () => {
  for (const dir of tempDirs) await rm(dir, { recursive: true, force: true });
});

function record(id: string, url: string, fetchedAt: string, text: string): ArchiveRecord {
  return {
    id,
    url,
    final_url: url,
    redirect_chain: [url],
    fetched_at: fetchedAt,
    http_status: 200,
    content_type: "text/html",
    format: "html",
    byte_length: text.length,
    title: null,
    text_sha256: sha256Text(text),
    snapshot: { status: "pending", requested_at: fetchedAt },
  };
}

const stores: [string, () => Promise<ArchiveStore>][] = [
  ["InMemoryArchiveStore", async () => new InMemoryArchiveStore()],
  [
    "FileSystemArchiveStore",
    async () => {
      const dir = await mkdtemp(join(tmpdir(), "opencred-archive-"));
      tempDirs.push(dir);
      return new FileSystemArchiveStore(dir);
    },
  ],
];

for (const [name, make] of stores) {
  describe(name, () => {
    it("stores text under its SHA-256", async () => {
      const store = await make();
      const sha = await store.putText("Caf\u00E9 \u201Cquoted\u201D");
      expect(sha).toBe(createHash("sha256").update(Buffer.from("Caf\u00E9 \u201Cquoted\u201D", "utf8")).digest("hex"));
      expect(await store.getText(sha)).toBe("Caf\u00E9 \u201Cquoted\u201D");
      expect(await store.putText("Caf\u00E9 \u201Cquoted\u201D")).toBe(sha);
      expect(await store.getText("0".repeat(64))).toBeNull();
    });

    it("upserts records and finds the latest fetch of a URL", async () => {
      const store = await make();
      const url = "https://example.com/a";
      await store.putRecord(record("ar_1", url, "2026-12-01T00:00:00.000Z", "old"));
      await store.putRecord(record("ar_2", url, "2026-12-02T00:00:00.000Z", "new"));
      await store.putRecord(record("ar_3", "https://example.com/b", "2026-12-03T00:00:00.000Z", "other"));
      expect((await store.latestRecordForUrl(url))?.id).toBe("ar_2");
      const updated = { ...record("ar_2", url, "2026-12-02T00:00:00.000Z", "new"), title: "Updated" };
      await store.putRecord(updated);
      expect(await store.getRecord("ar_2")).toEqual(updated);
      expect(await store.getRecord("ar_missing")).toBeNull();
      expect(await store.latestRecordForUrl("https://example.com/none")).toBeNull();
    });
  });
}

describe("FileSystemArchiveStore integrity", () => {
  it("refuses text whose file no longer matches its hash", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opencred-archive-"));
    tempDirs.push(dir);
    const store = new FileSystemArchiveStore(dir);
    const sha = await store.putText("original");
    await writeFile(join(dir, "texts", sha.slice(0, 2), `${sha}.txt`), "tampered");
    await expect(store.getText(sha)).rejects.toThrow("does not match its hash");
  });

  it("refuses record ids that could escape the store", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opencred-archive-"));
    tempDirs.push(dir);
    await expect(new FileSystemArchiveStore(dir).getRecord("../../etc/passwd")).rejects.toThrow("invalid archive record id");
  });
});
