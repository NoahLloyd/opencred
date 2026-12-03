import { describe, expect, it } from "bun:test";
import { DEFAULT_SNAPSHOT_SKIP_HOSTS, hostMatches, parseHostList, WaybackClient } from "../src/index.js";
import { FakeClock } from "./helpers.js";

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

function fakeFetch(handler: Handler) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const credentials = { accessKey: "access", secretKey: "secret" };

describe("WaybackClient with Save Page Now 2 credentials", () => {
  it("requests a capture, polls its job and returns the snapshot URL", async () => {
    let polls = 0;
    const { fetch, calls } = fakeFetch((url) => {
      if (url === "https://web.archive.org/save") return json({ url: "https://example.com/a", job_id: "job-1" });
      polls++;
      return polls < 3
        ? json({ status: "pending", job_id: "job-1" })
        : json({ status: "success", job_id: "job-1", timestamp: "20261203010203", original_url: "https://www.example.com/a" });
    });
    const clock = new FakeClock();
    const client = new WaybackClient({ fetch, clock, credentials, pollIntervalMs: 1_000 });
    expect(await client.requestSnapshot("https://example.com/a")).toEqual({
      status: "saved",
      archive_url: "https://web.archive.org/web/20261203010203/https://www.example.com/a",
    });
    expect(calls[0]!.init.method).toBe("POST");
    expect(String(calls[0]!.init.body)).toBe("url=https%3A%2F%2Fexample.com%2Fa");
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe("LOW access:secret");
    expect(calls.slice(1).map((c) => c.url)).toEqual(Array(3).fill("https://web.archive.org/save/status/job-1"));
    expect(clock.sleeps).toEqual([1_000, 1_000, 1_000]);
  });

  it("records a refused capture, a failed job, HTTP errors and a job that never finishes", async () => {
    const clock = new FakeClock();
    const refused = fakeFetch(() => json({ status: "error", status_ext: "error:blocked-url", message: "blocked" }));
    expect(await new WaybackClient({ fetch: refused.fetch, clock, credentials }).requestSnapshot("https://example.com/")).toEqual({
      status: "failed",
      error: "capture refused: error:blocked-url",
    });

    const failedJob = fakeFetch((url) => (url.endsWith("/save") ? json({ job_id: "j" }) : json({ status: "error", status_ext: "error:invalid-host-resolution" })));
    expect(await new WaybackClient({ fetch: failedJob.fetch, clock, credentials }).requestSnapshot("https://example.com/")).toEqual({
      status: "failed",
      error: "capture failed: error:invalid-host-resolution",
    });

    const limited = fakeFetch(() => new Response("slow down", { status: 429 }));
    expect(await new WaybackClient({ fetch: limited.fetch, clock, credentials }).requestSnapshot("https://example.com/")).toEqual({
      status: "failed",
      error: "capture request returned HTTP 429",
    });

    const stuck = fakeFetch((url) => (url.endsWith("/save") ? json({ job_id: "j" }) : json({ status: "pending" })));
    const outcome = await new WaybackClient({ fetch: stuck.fetch, clock, credentials, maxPolls: 4 }).requestSnapshot("https://example.com/");
    expect(outcome).toEqual({ status: "failed", error: "capture still pending after 4 status checks" });
    expect(stuck.calls).toHaveLength(5);
  });
});

describe("WaybackClient without credentials", () => {
  it("reads the snapshot from the anonymous capture's Content-Location or redirect", async () => {
    const clock = new FakeClock();
    const viaHeader = fakeFetch(() => new Response("", { status: 200, headers: { "content-location": "/web/20261203010203/https://example.com/a?b=1" } }));
    expect(await new WaybackClient({ fetch: viaHeader.fetch, clock }).requestSnapshot("https://example.com/a?b=1")).toEqual({
      status: "saved",
      archive_url: "https://web.archive.org/web/20261203010203/https://example.com/a?b=1",
    });
    expect(viaHeader.calls[0]!.url).toBe("https://web.archive.org/save/https://example.com/a?b=1");

    const viaRedirect = fakeFetch(() => new Response(null, { status: 302, headers: { location: "https://web.archive.org/web/20261203040506/https://example.com/" } }));
    expect(await new WaybackClient({ fetch: viaRedirect.fetch, clock }).requestSnapshot("https://example.com/")).toEqual({
      status: "saved",
      archive_url: "https://web.archive.org/web/20261203040506/https://example.com/",
    });
  });

  it("returns a failure instead of throwing", async () => {
    const clock = new FakeClock();
    const nothing = fakeFetch(() => new Response("busy", { status: 520 }));
    expect(await new WaybackClient({ fetch: nothing.fetch, clock }).requestSnapshot("https://example.com/")).toEqual({
      status: "failed",
      error: "anonymous capture returned HTTP 520 without a snapshot location",
    });
    const offline = fakeFetch(() => {
      throw new TypeError("fetch failed");
    });
    expect(await new WaybackClient({ fetch: offline.fetch, clock }).requestSnapshot("https://example.com/")).toEqual({
      status: "failed",
      error: "Wayback request failed: fetch failed",
    });
  });

  it("spaces capture requests", async () => {
    const clock = new FakeClock();
    const ok = fakeFetch(() => new Response("", { headers: { "content-location": "/web/20261203010203/https://example.com/" } }));
    const client = new WaybackClient({ fetch: ok.fetch, clock, requestIntervalMs: 5_000 });
    await Promise.all([client.requestSnapshot("https://example.com/"), client.requestSnapshot("https://example.com/"), client.requestSnapshot("https://example.com/")]);
    expect(clock.sleeps).toEqual([5_000, 10_000]);
  });
});

describe("snapshot skip list", () => {
  it("parses a comma-separated host list", () => {
    expect(parseHostList(" X.com, *.example.org ,, .news.example., ")).toEqual(["x.com", "example.org", "news.example"]);
    expect(parseHostList(undefined)).toEqual([]);
  });

  it("matches a host and its subdomains, not other hosts that end the same way", () => {
    const hosts = ["x.com", "example.org"];
    expect(hostMatches("https://x.com/a/status/1", hosts)).toBe(true);
    expect(hostMatches("https://mobile.x.com/a", hosts)).toBe(true);
    expect(hostMatches("https://WWW.Example.org./page", hosts)).toBe(true);
    expect(hostMatches("https://notx.com/a", hosts)).toBe(false);
    expect(hostMatches("https://example.org.evil.test/", hosts)).toBe(false);
    expect(hostMatches("not a url", hosts)).toBe(false);
    expect(hostMatches("https://x.com/", DEFAULT_SNAPSHOT_SKIP_HOSTS)).toBe(false);
  });
});
