import { describe, expect, it } from "bun:test";
import {
  HostRateLimiter,
  InMemoryArchiveStore,
  PageArchiver,
  PageFetchError,
  PageFetcher,
  sha256Text,
  TextExtractionError,
  type SnapshotRequester,
  type WaybackSnapshotOutcome,
} from "../src/index.js";
import { FakeClock, FakeTransport, fakeResolver, html, readFixture, redirect, xStatusPage, type FakeRoute } from "./helpers.js";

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

  describe("HTTP 200 answers that are not the document", () => {
    const WALL = "<title>Just a moment...</title><p>Checking your browser before accessing example.com.</p>";
    const STORY = "<title>Story</title><p>Acme shipped 1,808,581 units.</p>";

    async function walled(routes: Record<string, FakeRoute>, snapshots: SnapshotRequester | null = null) {
      const clock = new FakeClock("2026-12-03T10:00:00.000Z");
      const transport = new FakeTransport(routes);
      const fetcher = new PageFetcher({
        transport: transport.send,
        resolveHost: fakeResolver({ "example.com": ["93.184.216.34"], "x.com": ["93.184.216.40"], "twitter.com": ["93.184.216.41"] }).resolve,
        rateLimiter: new HostRateLimiter({ intervalMs: 0, clock }),
      });
      const store = new InMemoryArchiveStore();
      return { archiver: new PageArchiver({ fetcher, store, snapshots, clock }), store, clock, transport };
    }

    async function refusalCode(archiver: PageArchiver, url: string): Promise<string> {
      const error = await archiver.archive(url).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(TextExtractionError);
      return (error as TextExtractionError).code;
    }

    it("fails on a robot check, stores nothing, asks Wayback for nothing, and archives the page once it is served", async () => {
      const snapshots = deferredSnapshots();
      let served = WALL;
      const { archiver, store } = await walled({ "https://example.com/story": () => html(served) }, snapshots.requester);
      expect(await refusalCode(archiver, "https://example.com/story")).toBe("interstitial");
      expect(await store.latestRecordForUrl("https://example.com/story")).toBeNull();
      expect(snapshots.requested).toEqual([]);

      served = STORY;
      const archived = await archiver.archive("https://example.com/story");
      expect(archived.text).toBe("Acme shipped 1,808,581 units.");
      expect(snapshots.requested).toEqual(["https://example.com/story"]);
    });

    it("fails on a body with no text or almost none", async () => {
      const { archiver, store } = await walled({
        "https://example.com/empty": html(""),
        "https://example.com/script-only": html('<title>App</title><div id="root"></div><script>render()</script><noscript>Enable JavaScript to run this app.</noscript>'),
        "https://example.com/two-words": html("<title>Example</title><p>Loading…</p><p>Wait</p>"),
        "https://example.com/blank.txt": { status: 200, headers: { "content-type": "text/plain" }, body: new TextEncoder().encode(" \n ") },
      });
      for (const path of ["empty", "script-only", "two-words", "blank.txt"]) {
        expect([path, await refusalCode(archiver, `https://example.com/${path}`)]).toEqual([path, "no_text"]);
        expect(await store.latestRecordForUrl(`https://example.com/${path}`)).toBeNull();
      }
    });

    it("fails when the fetch is redirected to a sign-in page", async () => {
      const { archiver } = await walled({
        "https://example.com/members/story": redirect("https://example.com/login?next=%2Fmembers%2Fstory"),
        "https://example.com/login?next=%2Fmembers%2Fstory": html("<title>Welcome</title><p>Welcome back. Enter your email address and password to carry on reading.</p>"),
      });
      expect(await refusalCode(archiver, "https://example.com/members/story")).toBe("sign_in_redirect");
    });

    it("does not reuse a stored archive that would be refused today", async () => {
      const { archiver, store, clock, transport } = await walled({ "https://example.com/story": html(STORY) });
      const wallText = "Checking your browser before accessing example.com.";
      await store.putRecord({
        id: "ar_old_wall",
        url: "https://example.com/story",
        final_url: "https://example.com/story",
        redirect_chain: ["https://example.com/story"],
        fetched_at: clock.now().toISOString(),
        http_status: 200,
        content_type: "text/html",
        format: "html",
        byte_length: 90,
        title: "Just a moment...",
        text_sha256: await store.putText(wallText),
        snapshot: { status: "not_requested" },
      });
      clock.advance(60 * 1000);
      const archived = await archiver.archive("https://example.com/story");
      expect(archived.reused).toBe(false);
      expect(archived.text).toBe("Acme shipped 1,808,581 units.");
      expect(transport.requests).toHaveLength(1);
    });

    it("archives only the main post of an X status page and says so on the record", async () => {
      const post = "We will ship the Widget 2 in March.";
      const reply = "Acme will never ship the Widget 2, and I will eat my hat if it does.";
      const page = xStatusPage({ name: "Ada Example", text: post, others: [["Rival Account", reply]] });
      const { archiver, store, clock, transport } = await walled({
        "https://twitter.com/adaexample/status/1234567890123456789": redirect("https://x.com/adaexample/status/1234567890123456789", 301),
        "https://x.com/adaexample/status/1234567890123456789": html(page),
        "https://x.com/adaexample": html(page),
      });
      const archived = await archiver.archive("https://twitter.com/adaexample/status/1234567890123456789");
      expect(archived.text).toBe(post);
      expect(archived.record).toMatchObject({ final_url: "https://x.com/adaexample/status/1234567890123456789", format: "html", text_scope: "main_post", text_sha256: sha256Text(post) });
      expect(archived.record.text_truncated).toBeUndefined();
      expect((await store.getRecord(archived.record.id))?.text_scope).toBe("main_post");
      expect(await refusalCode(archiver, "https://x.com/adaexample")).toBe("no_main_post");

      // A main-post archive is reused like any other.
      clock.advance(60 * 1000);
      const again = await archiver.archive("https://twitter.com/adaexample/status/1234567890123456789");
      expect(again.reused).toBe(true);
      expect(transport.requests).toHaveLength(3);
    });

    it("fetches an X status page again when its stored archive holds the whole page", async () => {
      const post = "We will ship the Widget 2 in March.";
      const url = "https://x.com/adaexample/status/1234567890123456789";
      const { archiver, store, clock } = await walled({ [url]: html(xStatusPage({ name: "Ada Example", text: post, others: [["Rival Account", "Acme will never ship it."]] })) });
      const wholePage = `${post}\nRival Account\nAcme will never ship it.\nSign up now to get your own personalized timeline!`;
      await store.putRecord({
        id: "ar_old_whole_page",
        url,
        final_url: url,
        redirect_chain: [url],
        fetched_at: clock.now().toISOString(),
        http_status: 200,
        content_type: "text/html",
        format: "html",
        byte_length: 900,
        title: null,
        text_sha256: await store.putText(wholePage),
        snapshot: { status: "not_requested" },
      });
      clock.advance(60 * 1000);
      const archived = await archiver.archive(url);
      expect(archived.reused).toBe(false);
      expect(archived.text).toBe(post);
      expect(archived.record.text_scope).toBe("main_post");
    });

    it("records that only the start of a long post was archived when the page gives no more", async () => {
      const long = Array.from({ length: 60 }, (_, i) => `Sentence ${i + 1} of the long post.`).join(" ");
      const url = "https://x.com/adaexample/status/1234567890123456789";
      const { archiver } = await walled({ [url]: html(xStatusPage({ name: "Ada Example", text: long, headingText: null })) });
      const archived = await archiver.archive(url);
      expect(archived.record).toMatchObject({ text_scope: "main_post", text_truncated: true });
      expect(long.startsWith(archived.text)).toBe(true);
      expect(archived.text.length).toBeLessThan(300);
    });
  });

  it("throws on pages it may not fetch or cannot read, and never asks Wayback for them", async () => {
    const snapshots = deferredSnapshots();
    const { archiver } = await setup(snapshots.requester);
    await expect(archiver.archive("http://intranet.example.com/")).rejects.toBeInstanceOf(PageFetchError);
    await expect(archiver.archive("https://example.com/image")).rejects.toThrow("unsupported_content_type");
    expect(snapshots.requested).toEqual([]);
  });
});
