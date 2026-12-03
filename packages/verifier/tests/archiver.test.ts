import { describe, expect, it } from "bun:test";
import {
  HostRateLimiter,
  InMemoryArchiveStore,
  PageArchiver,
  PageFetchError,
  PageFetcher,
  sha256Text,
  type SnapshotRequester,
  type WaybackSnapshotOutcome,
} from "../src/index.js";
import { FakeClock, FakeTransport, fakeResolver, html, readFixture, redirect } from "./helpers.js";

function deferredSnapshots() {
  const requested: string[] = [];
  let release: (outcome: WaybackSnapshotOutcome) => void = () => {};
  const gate = new Promise<WaybackSnapshotOutcome>((resolve) => (release = resolve));
  const requester: SnapshotRequester = {
    requestSnapshot: async (url) => {
      requested.push(url);
      return gate;
    },
  };
  return { requester, requested, release: (outcome: WaybackSnapshotOutcome) => release(outcome) };
}

async function setup(snapshots: SnapshotRequester | null, snapshotSkipHosts: string[] = []) {
  const clock = new FakeClock("2026-12-03T10:00:00.000Z");
  const transport = new FakeTransport({
    "https://example.com/story": redirect("https://example.com/story/"),
    "https://example.com/story/": html("<title>Story</title><p>Acme shipped 1,808,581 units.</p>"),
    "https://example.com/report.pdf": { status: 200, headers: { "content-type": "application/pdf" }, body: await readFixture("report.pdf") },
    "https://example.com/image": { status: 200, headers: { "content-type": "image/png" }, body: new Uint8Array([137, 80, 78, 71]) },
  });
  const fetcher = new PageFetcher({
    transport: transport.send,
    resolveHost: fakeResolver({ "example.com": ["93.184.216.34"], "intranet.example.com": ["192.168.0.10"] }).resolve,
    rateLimiter: new HostRateLimiter({ intervalMs: 0, clock }),
  });
  const store = new InMemoryArchiveStore();
  const archiver = new PageArchiver({ fetcher, store, snapshots, clock, snapshotSkipHosts });
  return { archiver, store, clock, transport };
}

describe("PageArchiver", () => {
  it("stores the extracted text under its SHA-256 with an archive record", async () => {
    const { archiver, store } = await setup(null);
    const archived = await archiver.archive("https://example.com/story");
    expect(archived.reused).toBe(false);
    expect(archived.text).toBe("Acme shipped 1,808,581 units.");
    expect(archived.record).toMatchObject({
      url: "https://example.com/story",
      final_url: "https://example.com/story/",
      redirect_chain: ["https://example.com/story", "https://example.com/story/"],
      fetched_at: "2026-12-03T10:00:00.000Z",
      http_status: 200,
      format: "html",
      title: "Story",
      text_sha256: sha256Text("Acme shipped 1,808,581 units."),
      snapshot: { status: "not_requested" },
    });
    expect(archived.record.id).toMatch(/^ar_[0-9a-f]{24}$/);
    expect(await store.getText(archived.record.text_sha256)).toBe(archived.text);
    expect(await store.getRecord(archived.record.id)).toEqual(archived.record);
  });

  it("archives PDFs", async () => {
    const { archiver } = await setup(null);
    const archived = await archiver.archive("https://example.com/report.pdf");
    expect(archived.record.format).toBe("pdf");
    expect(archived.text).toContain("inter-\nnational");
  });

  it("returns before the Wayback snapshot finishes, then records the snapshot URL", async () => {
    const snapshots = deferredSnapshots();
    const { archiver, store } = await setup(snapshots.requester);
    const archived = await archiver.archive("https://example.com/story");
    expect(archived.record.snapshot).toEqual({ status: "pending", requested_at: "2026-12-03T10:00:00.000Z", attempt: 1 });
    expect(snapshots.requested).toEqual(["https://example.com/story"]);
    expect((await store.getRecord(archived.record.id))?.snapshot.status).toBe("pending");

    snapshots.release({ status: "saved", archive_url: "https://web.archive.org/web/20261203100000/https://example.com/story" });
    const settled = await archived.snapshot;
    expect(settled.snapshot).toEqual({
      status: "saved",
      requested_at: "2026-12-03T10:00:00.000Z",
      completed_at: "2026-12-03T10:00:00.000Z",
      archive_url: "https://web.archive.org/web/20261203100000/https://example.com/story",
      attempt: 1,
    });
    expect(await store.getRecord(archived.record.id)).toEqual(settled);
    expect(archiver.snapshotProgress(settled)).toEqual({ state: "saved", archive_url: "https://web.archive.org/web/20261203100000/https://example.com/story" });
  });

  it("records a failed snapshot without failing the archive", async () => {
    const failing: SnapshotRequester = {
      requestSnapshot: async () => {
        throw new Error("boom");
      },
    };
    const { archiver, store } = await setup(failing);
    const archived = await archiver.archive("https://example.com/story");
    const settled = await archived.snapshot;
    expect(settled.snapshot).toMatchObject({ status: "failed", error: "snapshot request threw: boom" });
    expect((await store.getRecord(archived.record.id))?.snapshot.status).toBe("failed");
  });

  it("reuses a recent archive of the same URL and fetches again once it is old", async () => {
    const snapshots = deferredSnapshots();
    const { archiver, clock, transport } = await setup(snapshots.requester);
    const first = await archiver.archive("https://example.com/story");
    clock.advance(60 * 60 * 1000);
    const second = await archiver.archive("https://example.com/story");
    expect(second.reused).toBe(true);
    expect(second.record.id).toBe(first.record.id);
    expect(second.text).toBe(first.text);
    expect(transport.requests).toHaveLength(2);
    expect(snapshots.requested).toHaveLength(1);

    clock.advance(24 * 60 * 60 * 1000);
    const third = await archiver.archive("https://example.com/story");
    expect(third.reused).toBe(false);
    expect(third.record.id).not.toBe(first.record.id);
    expect(transport.requests).toHaveLength(4);
  });

  it("records a skip-listed host as skipped and never asks Wayback for it", async () => {
    const snapshots = deferredSnapshots();
    const { archiver, store } = await setup(snapshots.requester, ["example.com"]);
    const archived = await archiver.archive("https://example.com/story");
    expect(archived.record.snapshot).toEqual({ status: "skipped", reason: "host is on the snapshot skip list" });
    expect(await archived.snapshot).toEqual(archived.record);
    expect(archiver.snapshotProgress(archived.record)).toEqual({ state: "skipped" });
    expect(await archiver.retrySnapshot(archived.record)).toEqual(archived.record);
    expect((await store.getRecord(archived.record.id))?.snapshot.status).toBe("skipped");
    expect(snapshots.requested).toEqual([]);
  });

  it("retries a failed snapshot up to three attempts in all, then reports it failed", async () => {
    const requested: string[] = [];
    const failing: SnapshotRequester = {
      requestSnapshot: async (url) => {
        requested.push(url);
        return { status: "failed", error: "capture refused" };
      },
    };
    const { archiver, store, clock } = await setup(failing);
    let record = await (await archiver.archive("https://example.com/story")).snapshot;
    expect(archiver.snapshotProgress(record)).toEqual({ state: "due", attempts: 1 });
    clock.advance(60 * 60 * 1000);
    record = await archiver.retrySnapshot(record);
    expect(record.snapshot).toMatchObject({ status: "failed", attempt: 2, requested_at: "2026-12-03T11:00:00.000Z" });
    record = await archiver.retrySnapshot(record);
    expect(record.snapshot).toMatchObject({ status: "failed", attempt: 3 });
    expect(archiver.snapshotProgress(record)).toEqual({ state: "failed" });
    expect(await archiver.retrySnapshot(record)).toEqual(record);
    expect(requested).toHaveLength(3);
    expect(await store.getRecord(record.id)).toEqual(record);
  });

  it("requests a snapshot for a page archived without one, and treats a long-pending request as lost", async () => {
    const { archiver: bulk, store, clock } = await setup(null);
    const record = (await bulk.archive("https://example.com/story")).record;
    expect(bulk.snapshotProgress(record)).toEqual({ state: "due", attempts: 0 });
    expect(await bulk.retrySnapshot(record)).toEqual(record);

    const snapshots = deferredSnapshots();
    const archiver = new PageArchiver({ fetcher: new PageFetcher({ transport: async () => ({ status: 404, headers: {}, body: new Uint8Array() }) }), store, snapshots: snapshots.requester, clock });
    const settling = archiver.retrySnapshot(record);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const pending = (await store.getRecord(record.id))!;
    expect(pending.snapshot).toEqual({ status: "pending", requested_at: "2026-12-03T10:00:00.000Z", attempt: 1 });
    expect(archiver.snapshotProgress(pending)).toEqual({ state: "in_flight" });
    clock.advance(3 * 60 * 60 * 1000);
    expect(archiver.snapshotProgress(pending)).toEqual({ state: "due", attempts: 1 });
    snapshots.release({ status: "saved", archive_url: "https://web.archive.org/web/20261203100000/https://example.com/story" });
    expect((await settling).snapshot.status).toBe("saved");
    expect(snapshots.requested).toEqual(["https://example.com/story"]);
  });

  it("throws on pages it may not fetch or cannot read, and never asks Wayback for them", async () => {
    const snapshots = deferredSnapshots();
    const { archiver } = await setup(snapshots.requester);
    await expect(archiver.archive("http://intranet.example.com/")).rejects.toBeInstanceOf(PageFetchError);
    await expect(archiver.archive("https://example.com/image")).rejects.toThrow("unsupported_content_type");
    expect(snapshots.requested).toEqual([]);
  });
});
