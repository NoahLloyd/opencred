import { describe, expect, it } from "bun:test";
import { HostRateLimiter, PageFetchError, PageFetcher, TransportBodyTooLargeError, type PageFetcherOptions } from "../src/index.js";
import { FakeClock, FakeTransport, fakeResolver, html, redirect, type FakeRoute } from "./helpers.js";

const DNS = {
  "example.com": ["93.184.216.34"],
  "www.example.com": ["93.184.216.34"],
  "news.example.org": ["2606:2800:220:1:248:1893:25c8:1946"],
  "internal.example.com": ["10.0.0.5"],
  "rebind.example.com": ["93.184.216.40", "127.0.0.1"],
  "metadata.example.net": ["169.254.169.254"],
  "v6local.example.net": ["::1"],
};

function setup(routes: Record<string, FakeRoute>, options: Partial<PageFetcherOptions> = {}) {
  const transport = new FakeTransport(routes);
  const dns = fakeResolver(DNS);
  const clock = new FakeClock();
  const fetcher = new PageFetcher({
    transport: transport.send,
    resolveHost: dns.resolve,
    rateLimiter: new HostRateLimiter({ intervalMs: 1_000, clock }),
    ...options,
  });
  return { fetcher, transport, dns, clock };
}

async function fetchError(promise: Promise<unknown>): Promise<PageFetchError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(PageFetchError);
    return error as PageFetchError;
  }
  throw new Error("expected the fetch to fail");
}

describe("PageFetcher", () => {
  it("fetches a page and connects to the address it checked", async () => {
    const { fetcher, transport } = setup({ "https://example.com/a": html("<p>hello</p>") });
    const page = await fetcher.fetch("https://example.com/a#section");
    expect(page.status).toBe(200);
    expect(page.finalUrl).toBe("https://example.com/a");
    expect(page.redirectChain).toEqual(["https://example.com/a"]);
    expect(page.contentType).toBe("text/html; charset=utf-8");
    expect(new TextDecoder().decode(page.body)).toBe("<p>hello</p>");
    expect(transport.requests[0]!.address).toBe("93.184.216.34");
    expect(transport.requests[0]!.headers["user-agent"]).toContain("opencred-verifier");
  });

  it("follows a redirect chain, re-checking and rate-limiting every hop", async () => {
    const { fetcher, transport, dns } = setup({
      "http://example.com/old": redirect("https://www.example.com/moved", 301),
      "https://www.example.com/moved": redirect("/final?x=1", 307),
      "https://www.example.com/final?x=1": redirect("https://news.example.org/story", 308),
      "https://news.example.org/story": html("<p>story</p>"),
    });
    const page = await fetcher.fetch("http://example.com/old");
    expect(page.finalUrl).toBe("https://news.example.org/story");
    expect(page.redirectChain).toEqual([
      "http://example.com/old",
      "https://www.example.com/moved",
      "https://www.example.com/final?x=1",
      "https://news.example.org/story",
    ]);
    expect(dns.lookups).toEqual(["example.com", "www.example.com", "www.example.com", "news.example.org"]);
    expect(transport.requests.map((r) => r.address)).toEqual(["93.184.216.34", "93.184.216.34", "93.184.216.34", "2606:2800:220:1:248:1893:25c8:1946"]);
  });

  it("refuses loopback, metadata and IPv6 loopback literals before any request", async () => {
    const { fetcher, transport } = setup({});
    for (const url of ["http://127.0.0.1/", "http://169.254.169.254/latest/meta-data/", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://2130706433/", "http://0x7f.0.0.1/", "http://10.1.2.3/"]) {
      expect((await fetchError(fetcher.fetch(url))).code).toBe("blocked_address");
    }
    expect(transport.requests).toHaveLength(0);
  });

  it("refuses a public name that resolves to a private, metadata or loopback address", async () => {
    const { fetcher, transport } = setup({});
    for (const url of ["https://internal.example.com/", "http://metadata.example.net/", "http://v6local.example.net/"]) {
      expect((await fetchError(fetcher.fetch(url))).code).toBe("blocked_address");
    }
    expect(transport.requests).toHaveLength(0);
  });

  it("refuses a name when any of its addresses is private", async () => {
    const { fetcher, transport } = setup({});
    const error = await fetchError(fetcher.fetch("https://rebind.example.com/"));
    expect(error.code).toBe("blocked_address");
    expect(error.message).toContain("127.0.0.1");
    expect(transport.requests).toHaveLength(0);
  });

  it("refuses redirects to private addresses and to non-http schemes", async () => {
    const { fetcher, transport } = setup({
      "https://example.com/to-metadata": redirect("http://169.254.169.254/latest/meta-data/"),
      "https://example.com/to-internal": redirect("https://internal.example.com/admin"),
      "https://example.com/to-file": redirect("file:///etc/passwd"),
      "https://example.com/to-gopher": redirect("gopher://example.com/"),
      "https://example.com/to-v6": redirect("http://[::1]:80/"),
    });
    expect((await fetchError(fetcher.fetch("https://example.com/to-metadata"))).code).toBe("blocked_address");
    expect((await fetchError(fetcher.fetch("https://example.com/to-internal"))).code).toBe("blocked_address");
    expect((await fetchError(fetcher.fetch("https://example.com/to-file"))).code).toBe("blocked_scheme");
    expect((await fetchError(fetcher.fetch("https://example.com/to-gopher"))).code).toBe("blocked_scheme");
    expect((await fetchError(fetcher.fetch("https://example.com/to-v6"))).code).toBe("blocked_address");
    expect(transport.requests.every((r) => r.url.hostname === "example.com")).toBe(true);
  });

  it("refuses non-http schemes, credentials and unusual ports", async () => {
    const { fetcher } = setup({});
    expect((await fetchError(fetcher.fetch("ftp://example.com/file"))).code).toBe("blocked_scheme");
    expect((await fetchError(fetcher.fetch("file:///etc/passwd"))).code).toBe("blocked_scheme");
    expect((await fetchError(fetcher.fetch("https://user:secret@example.com/"))).code).toBe("blocked_credentials");
    expect((await fetchError(fetcher.fetch("http://example.com:6379/"))).code).toBe("blocked_port");
    expect((await fetchError(fetcher.fetch("not a url"))).code).toBe("invalid_url");
    expect((await fetchError(fetcher.fetch("https://unknown.example.com/"))).code).toBe("dns_failed");
  });

  it("stops after too many redirects and on a redirect without Location", async () => {
    const loop: Record<string, FakeRoute> = {};
    for (let i = 0; i < 10; i++) loop[`https://example.com/${i}`] = redirect(`/${i + 1}`);
    loop["https://example.com/bad"] = { status: 302, headers: {}, body: new Uint8Array() };
    const { fetcher, transport } = setup(loop, { maxRedirects: 3 });
    expect((await fetchError(fetcher.fetch("https://example.com/0"))).code).toBe("too_many_redirects");
    expect(transport.requests).toHaveLength(4);
    expect((await fetchError(fetcher.fetch("https://example.com/bad"))).code).toBe("bad_redirect");
  });

  it("reports HTTP errors", async () => {
    const { fetcher } = setup({ "https://example.com/gone": html("gone", 410) });
    const error = await fetchError(fetcher.fetch("https://example.com/gone"));
    expect(error.code).toBe("http_status");
    expect(error.message).toContain("410");
    expect((await fetchError(fetcher.fetch("https://example.com/missing"))).code).toBe("http_status");
  });

  it("passes the size cap to the transport and refuses bodies over it", async () => {
    const big = new Uint8Array(2_048);
    const { fetcher, transport } = setup(
      {
        "https://example.com/big": { status: 200, headers: { "content-type": "text/plain" }, body: big },
        "https://example.com/streamed": () => {
          throw new TransportBodyTooLargeError(1_024);
        },
      },
      { maxBytes: 1_024 },
    );
    expect((await fetchError(fetcher.fetch("https://example.com/big"))).code).toBe("too_large");
    expect((await fetchError(fetcher.fetch("https://example.com/streamed"))).code).toBe("too_large");
    expect(transport.requests[0]!.maxBytes).toBe(1_024);
  });

  it("times out a request that does not answer", async () => {
    const hang = (request: { signal: AbortSignal }) =>
      new Promise<never>((_resolve, reject) => request.signal.addEventListener("abort", () => reject(new Error("aborted"))));
    const { fetcher } = setup({ "https://example.com/slow": hang }, { requestTimeoutMs: 20 });
    expect((await fetchError(fetcher.fetch("https://example.com/slow"))).code).toBe("timeout");
  });

  it("reports transport failures as network errors", async () => {
    const { fetcher } = setup({
      "https://example.com/reset": () => {
        throw new Error("ECONNRESET");
      },
    });
    const error = await fetchError(fetcher.fetch("https://example.com/reset"));
    expect(error.code).toBe("network_error");
    expect(error.message).toContain("ECONNRESET");
  });

  it("spaces requests to the same host and not to different hosts", async () => {
    const { fetcher, clock } = setup({
      "https://example.com/1": html("1"),
      "https://example.com/2": html("2"),
      "https://example.com/3": html("3"),
      "https://news.example.org/1": html("n"),
    });
    await Promise.all([
      fetcher.fetch("https://example.com/1"),
      fetcher.fetch("https://example.com/2"),
      fetcher.fetch("https://news.example.org/1"),
      fetcher.fetch("https://example.com/3"),
    ]);
    expect(clock.sleeps.sort((a, b) => a - b)).toEqual([1_000, 2_000]);
  });
});

describe("HostRateLimiter", () => {
  it("lets a host go again once the interval has passed, and ignores case", async () => {
    const clock = new FakeClock();
    const limiter = new HostRateLimiter({ intervalMs: 500, clock });
    await limiter.acquire("Example.com");
    await limiter.acquire("example.COM");
    expect(clock.sleeps).toEqual([500]);
    clock.advance(10_000);
    await limiter.acquire("example.com");
    expect(clock.sleeps).toEqual([500]);
  });
});
