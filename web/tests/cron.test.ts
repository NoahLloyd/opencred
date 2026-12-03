import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Document } from "@opencred/core";
import { HostRateLimiter, PageArchiver, PageFetcher, type SnapshotRequester, type TransportRequest, type TransportResponse, type VerifierClock } from "@opencred/verifier";
import { RecordStoreArchiveStore } from "../src/lib/contributions/archive-store";
import { processPendingWork } from "../src/lib/contributions/cron";
import type { SeedRecords } from "../src/lib/contributions/seed";
import type { ApiContext } from "../src/lib/contributions/service";
import { FileSystemRecordStore } from "../src/lib/contributions/store";

/** Virtual time: sleeping and fetching move the clock instead of waiting. */
class VirtualClock implements VerifierClock {
  time = Date.parse("2026-12-03T05:00:00.000Z");
  now(): Date {
    return new Date(this.time);
  }
  async sleep(ms: number): Promise<void> {
    this.time += ms;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

let dir: string;

function pendingDocument(id: string, url: string): Document {
  return {
    id,
    url,
    title: id,
    published_at: null,
    text_sha256: null,
    archive_url: null,
    archive_status: "pending",
    added_by: "etak",
    person_ids: ["s_ada"],
    extraction_complete: false,
  };
}

function setup(documents: Document[], fetchMs = 500) {
  const store = new FileSystemRecordStore(dir);
  const archiveStore = new RecordStoreArchiveStore(store);
  const clock = new VirtualClock();
  const inFlight = new Map<string, number>();
  const stats = { maxInFlight: 0, maxSameHost: 0, order: [] as string[] };
  const transport = async (request: TransportRequest): Promise<TransportResponse> => {
    const host = request.url.hostname;
    inFlight.set(host, (inFlight.get(host) ?? 0) + 1);
    stats.maxSameHost = Math.max(stats.maxSameHost, inFlight.get(host)!);
    stats.maxInFlight = Math.max(stats.maxInFlight, [...inFlight.values()].reduce((a, b) => a + b, 0));
    stats.order.push(request.url.href);
    await new Promise((resolve) => setTimeout(resolve, 2));
    clock.time += fetchMs;
    inFlight.set(host, inFlight.get(host)! - 1);
    const body = new TextEncoder().encode("<html><body><p>Page " + request.url.href + "</p></body></html>");
    return { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, body };
  };
  const fetcher = new PageFetcher({ transport, resolveHost: async () => ["93.184.216.34"], rateLimiter: new HostRateLimiter({ intervalMs: 1000, clock }) });
  const snapshotUrls: string[] = [];
  const snapshots: SnapshotRequester = {
    requestSnapshot: async (url) => {
      snapshotUrls.push(url);
      return { status: "failed", error: "test" };
    },
  };
  const seed: SeedRecords = { persons: [{ id: "s_ada", slug: "ada", name: "Ada", kind: "person", public_links: {} }], documents, claims: [], criteria: [] };
  const context: ApiContext = {
    store,
    archiveStore,
    archiver: new PageArchiver({ fetcher, store: archiveStore, snapshots, clock }),
    bulkArchiver: new PageArchiver({ fetcher, store: archiveStore, snapshots: null, clock }),
    seed: async () => seed,
    methodVersion: "mv_0123456789abcdef",
    auditorKeys: new Map(),
    github: null,
    clock,
    randomHex: () => "00",
    randomIndex: () => 0,
    waitUntil: () => {},
  };
  return { context, stats, snapshotUrls };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "opencred-cron-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("processPendingWork", () => {
  it("fetches different hosts in parallel but one page at a time per host, in id order", async () => {
    const documents = [
      ...Array.from({ length: 4 }, (_, i) => pendingDocument("d_a" + i, "https://a.example/" + i)),
      ...Array.from({ length: 2 }, (_, i) => pendingDocument("d_b" + i, "https://b.example/" + i)),
      pendingDocument("d_c0", "https://c.example/0"),
    ];
    const { context, stats } = setup(documents);
    const result = (await processPendingWork(context, { concurrency: 3 })).body as Record<string, unknown>;
    expect(result).toMatchObject({ pending_documents: 7, failed: [], remaining: 0, stopped_by: "done" });
    expect(result.archived).toEqual(documents.map((d) => d.id).sort());
    expect(stats.maxInFlight).toBe(3);
    expect(stats.maxSameHost).toBe(1);
    expect(stats.order.filter((url) => url.startsWith("https://a.example/"))).toEqual([0, 1, 2, 3].map((i) => "https://a.example/" + i));
  });

  it("stops starting pages at the time budget and leaves the rest for the next run", async () => {
    const documents = Array.from({ length: 30 }, (_, i) => pendingDocument("d_x" + String(i).padStart(2, "0"), "https://x.example/" + i));
    const { context } = setup(documents);
    const first = (await processPendingWork(context, { archiveBudgetMs: 10_000 })).body as { archived: string[]; remaining: number; stopped_by: string };
    expect(first.stopped_by).toBe("time_budget");
    expect(first.archived.length).toBeGreaterThan(0);
    expect(first.archived.length).toBeLessThan(30);
    expect(first.remaining).toBe(30 - first.archived.length);
    // One host, one page a second at most: the per-host delay still holds.
    expect(first.archived.length).toBeLessThanOrEqual(11);

    const second = (await processPendingWork(context, { archiveBudgetMs: 10_000 })).body as { archived: string[]; pending_documents: number };
    expect(second.pending_documents).toBe(first.remaining);
    expect(second.archived.some((id) => first.archived.includes(id))).toBe(false);
    expect(second.archived[0]! > first.archived[first.archived.length - 1]!).toBe(true);
  });

  it("stops at the document limit", async () => {
    const documents = Array.from({ length: 5 }, (_, i) => pendingDocument("d_h" + i, "https://h" + i + ".example/"));
    const { context } = setup(documents);
    const result = (await processPendingWork(context, { limit: 2 })).body as { archived: string[]; stopped_by: string; remaining: number };
    expect(result.archived).toHaveLength(2);
    expect(result.remaining).toBe(3);
    expect(result.stopped_by).toBe("limit");
  });

  it("requests Wayback snapshots only for the first pages of a run", async () => {
    const documents = Array.from({ length: 6 }, (_, i) => pendingDocument("d_s" + i, "https://s" + i + ".example/"));
    const { context, snapshotUrls } = setup(documents);
    const result = (await processPendingWork(context, { snapshotsPerRun: 2 })).body as { archived: string[]; snapshot_requests: number };
    expect(result.archived).toHaveLength(6);
    expect(result.snapshot_requests).toBe(2);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(snapshotUrls).toHaveLength(2);
    const stored = (await Bun.file(join(dir, "documents", "d_s5.json")).json()) as Document;
    expect(stored.archive_status).toBe("archived");
  });
});
