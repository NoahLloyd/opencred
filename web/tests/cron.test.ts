import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Document } from "@opencred/core";
import { HostRateLimiter, PageArchiver, PageFetcher, type SnapshotRequester, type TransportRequest, type TransportResponse, type VerifierClock, type WaybackSnapshotOutcome } from "@opencred/verifier";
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

function setup(documents: Document[], fetchMs = 500, options: { skipHosts?: string[]; outcome?: (url: string) => WaybackSnapshotOutcome } = {}) {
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
    const body = new TextEncoder().encode("<html><body><p>Page text for " + request.url.href + "</p></body></html>");
    return { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, body };
  };
  const fetcher = new PageFetcher({ transport, resolveHost: async () => ["93.184.216.34"], rateLimiter: new HostRateLimiter({ intervalMs: 1000, clock }) });
  const snapshotUrls: string[] = [];
  const snapshots: SnapshotRequester = {
    requestSnapshot: async (url) => {
      snapshotUrls.push(url);
      return options.outcome?.(url) ?? { status: "failed", error: "test" };
    },
  };
  const snapshotSkipHosts = options.skipHosts ?? [];
  const background: Promise<unknown>[] = [];
  const seed: SeedRecords = { persons: [{ id: "s_ada", slug: "ada", name: "Ada", kind: "person", public_links: {} }], documents, claims: [], criteria: [], verdicts: [] };
  const context: ApiContext = {
    store,
    archiveStore,
    archiver: new PageArchiver({ fetcher, store: archiveStore, snapshots, clock, snapshotSkipHosts }),
    bulkArchiver: new PageArchiver({ fetcher, store: archiveStore, snapshots: null, clock, snapshotSkipHosts }),
    seed: async () => seed,
    methodVersion: "mv_0123456789abcdef",
    auditorKeys: new Map(),
    github: null,
    clock,
    randomHex: () => "00",
    randomIndex: () => 0,
    waitUntil: (promise) => background.push(promise),
  };
  /** Waits for the background snapshot requests started so far. */
  const settled = () => Promise.all(background.splice(0));
  return { context, stats, snapshotUrls, settled, clock };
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

  it("attempts a snapshot for every archived document over later runs, and records failed after three attempts", async () => {
    const documents = Array.from({ length: 3 }, (_, i) => pendingDocument("d_s" + i, "https://s" + i + ".example/"));
    const { context, snapshotUrls, settled } = setup(documents);
    const readDocument = async (id: string) => (await Bun.file(join(dir, "documents", id + ".json")).json()) as Document;

    await processPendingWork(context, { snapshotsPerRun: 2 });
    await settled();
    expect([...snapshotUrls].sort()).toEqual(["https://s0.example/", "https://s1.example/"]);
    expect((await readDocument("d_s0")).snapshot_status).toBeUndefined();

    // The page archived without a request comes first, then the oldest failure with attempts left.
    const second = (await processPendingWork(context, { snapshotsPerRun: 2 })).body as { snapshot_requests: number };
    await settled();
    expect(second.snapshot_requests).toBe(2);
    expect(snapshotUrls.slice(2).sort()).toEqual(["https://s0.example/", "https://s2.example/"]);

    for (let run = 0; run < 5; run++) {
      await processPendingWork(context, { snapshotsPerRun: 2 });
      await settled();
    }
    expect(snapshotUrls).toHaveLength(9);
    for (const id of ["d_s0", "d_s1", "d_s2"]) {
      expect(await readDocument(id)).toMatchObject({ archive_status: "archived", archive_url: null, snapshot_status: "failed" });
    }
    const last = (await processPendingWork(context)).body as { snapshot_requests: number; snapshot_links_checked: number };
    expect(last).toMatchObject({ snapshot_requests: 0, snapshot_links_checked: 0 });
  });

  it("records saved snapshots with their link, and skip-listed hosts as skipped with no request", async () => {
    const archivedEarlier: Document = {
      ...pendingDocument("d_old", "https://old.example/"),
      archive_status: "archived",
      text_sha256: "a".repeat(64),
      archived_at: "2026-12-01T00:00:00.000Z",
      archive_url: "https://web.archive.org/web/20261201000000/https://old.example/",
    };
    const documents = [
      pendingDocument("d_a", "https://a.example/"),
      pendingDocument("d_x", "https://x.example/1"),
      pendingDocument("d_y", "https://news.x.example/2"),
      archivedEarlier,
    ];
    const { context, snapshotUrls, settled } = setup(documents, 500, {
      skipHosts: ["x.example"],
      outcome: (url) => ({ status: "saved", archive_url: "https://web.archive.org/web/20261203050000/" + url }),
    });
    const readDocument = async (id: string) => (await Bun.file(join(dir, "documents", id + ".json")).json()) as Document;

    const first = (await processPendingWork(context)).body as Record<string, unknown>;
    await settled();
    expect(first).toMatchObject({ snapshot_requests: 1, snapshot_links_added: [], snapshot_outcomes_recorded: { saved: 1, skipped: 2, failed: 0 } });
    expect(snapshotUrls).toEqual(["https://a.example/"]);
    expect(await readDocument("d_x")).toMatchObject({ archive_url: null, snapshot_status: "skipped" });
    expect(await readDocument("d_y")).toMatchObject({ archive_url: null, snapshot_status: "skipped" });
    expect(await readDocument("d_old")).toMatchObject({ archive_url: archivedEarlier.archive_url, snapshot_status: "saved" });

    const second = (await processPendingWork(context)).body as Record<string, unknown>;
    expect(second).toMatchObject({ snapshot_requests: 0, snapshot_links_checked: 1, snapshot_links_added: ["d_a"] });
    expect(await readDocument("d_a")).toMatchObject({ archive_url: "https://web.archive.org/web/20261203050000/https://a.example/", snapshot_status: "saved" });
    expect(snapshotUrls).toHaveLength(1);
  });
});
