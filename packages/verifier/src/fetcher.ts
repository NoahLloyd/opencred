import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { isPublicIpAddress } from "./address.js";
import { HostRateLimiter } from "./rate-limit.js";
import { nodeTransport, TransportBodyTooLargeError, type Transport } from "./transport.js";

export const DEFAULT_FETCH_MAX_BYTES = 10 * 1024 * 1024;
export const DEFAULT_FETCH_REQUEST_TIMEOUT_MS = 15_000;
export const DEFAULT_FETCH_TOTAL_TIMEOUT_MS = 30_000;
export const DEFAULT_FETCH_MAX_REDIRECTS = 5;
export const DEFAULT_FETCH_ALLOWED_PORTS: readonly number[] = [80, 443];
export const DEFAULT_FETCH_USER_AGENT = "opencred-verifier/0.1 (+https://github.com/opencred-ai/opencred)";

const REDIRECT_STATUSES: ReadonlySet<number> = new Set([301, 302, 303, 307, 308]);

/** Resolves a host name to the IP addresses it points at. */
export type HostResolver = (hostname: string) => Promise<string[]>;

/** Default resolver: the system resolver (getaddrinfo), every address, in the order returned. */
export const systemHostResolver: HostResolver = async (hostname) =>
  (await lookup(hostname, { all: true, verbatim: true })).map((entry) => entry.address);

export type PageFetchErrorCode =
  | "invalid_url"
  | "blocked_scheme"
  | "blocked_credentials"
  | "blocked_port"
  | "blocked_address"
  | "dns_failed"
  | "too_many_redirects"
  | "bad_redirect"
  | "http_status"
  | "too_large"
  | "timeout"
  | "network_error";

export class PageFetchError extends Error {
  constructor(
    readonly code: PageFetchErrorCode,
    readonly url: string,
    message: string,
  ) {
    super(`${code}: ${message} (${url})`);
    this.name = "PageFetchError";
  }
}

export interface FetchedPage {
  /** The URL asked for. */
  requestedUrl: string;
  /** The URL the body came from after redirects. */
  finalUrl: string;
  /** Every URL requested, in order, from requestedUrl to finalUrl. */
  redirectChain: string[];
  status: number;
  contentType: string | null;
  body: Uint8Array;
}

export interface PageFetcherOptions {
  transport?: Transport;
  resolveHost?: HostResolver;
  /** Shared per-host limiter; every hop of a redirect chain waits for its own host. */
  rateLimiter?: HostRateLimiter;
  maxBytes?: number;
  requestTimeoutMs?: number;
  totalTimeoutMs?: number;
  maxRedirects?: number;
  allowedPorts?: readonly number[];
  userAgent?: string;
}

/**
 * Fetches public web pages for archiving, refusing anything that is not a public http(s) page.
 *
 * Every URL, including every redirect hop, must be http or https, carry no user name or password, use
 * an allowed port, and have a host whose every resolved address is public (see isPublicIpAddress); the
 * connection is pinned to the checked address. Requests are rate-limited per host, bodies are capped
 * at maxBytes after decompression, each request has its own timeout and the whole fetch a total one.
 */
export class PageFetcher {
  private readonly transport: Transport;
  private readonly resolveHost: HostResolver;
  private readonly rateLimiter: HostRateLimiter;
  private readonly maxBytes: number;
  private readonly requestTimeoutMs: number;
  private readonly totalTimeoutMs: number;
  private readonly maxRedirects: number;
  private readonly allowedPorts: ReadonlySet<number>;
  private readonly userAgent: string;

  constructor(options: PageFetcherOptions = {}) {
    this.transport = options.transport ?? nodeTransport;
    this.resolveHost = options.resolveHost ?? systemHostResolver;
    this.rateLimiter = options.rateLimiter ?? new HostRateLimiter();
    this.maxBytes = options.maxBytes ?? DEFAULT_FETCH_MAX_BYTES;
    this.requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_FETCH_REQUEST_TIMEOUT_MS;
    this.totalTimeoutMs = options.totalTimeoutMs ?? DEFAULT_FETCH_TOTAL_TIMEOUT_MS;
    this.maxRedirects = options.maxRedirects ?? DEFAULT_FETCH_MAX_REDIRECTS;
    this.allowedPorts = new Set(options.allowedPorts ?? DEFAULT_FETCH_ALLOWED_PORTS);
    this.userAgent = options.userAgent ?? DEFAULT_FETCH_USER_AGENT;
  }

  async fetch(url: string): Promise<FetchedPage> {
    const total = AbortSignal.timeout(this.totalTimeoutMs);
    const redirectChain: string[] = [];
    let current = this.parseUrl(url, url);
    for (;;) {
      redirectChain.push(current.href);
      const address = await this.checkTarget(current);
      await this.rateLimiter.acquire(current.hostname);
      const response = await this.send(current, address, total);
      if (REDIRECT_STATUSES.has(response.status)) {
        const location = response.headers["location"];
        if (!location) throw new PageFetchError("bad_redirect", current.href, `HTTP ${response.status} without a Location header`);
        if (redirectChain.length > this.maxRedirects) {
          throw new PageFetchError("too_many_redirects", url, `more than ${this.maxRedirects} redirects`);
        }
        current = this.parseUrl(location, current.href, current);
        continue;
      }
      if (response.status < 200 || response.status > 299) {
        throw new PageFetchError("http_status", current.href, `HTTP ${response.status}`);
      }
      if (response.body.length > this.maxBytes) {
        throw new PageFetchError("too_large", current.href, `body exceeds ${this.maxBytes} bytes`);
      }
      return {
        requestedUrl: url,
        finalUrl: current.href,
        redirectChain,
        status: response.status,
        contentType: response.headers["content-type"] ?? null,
        body: response.body,
      };
    }
  }

  private parseUrl(raw: string, reportAs: string, base?: URL): URL {
    let parsed: URL;
    try {
      parsed = new URL(raw, base);
    } catch {
      throw new PageFetchError(base ? "bad_redirect" : "invalid_url", reportAs, `not a valid URL: ${raw}`);
    }
    parsed.hash = "";
    return parsed;
  }

  /** Checks scheme, credentials, port and every resolved address; returns the address to connect to. */
  private async checkTarget(url: URL): Promise<string> {
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new PageFetchError("blocked_scheme", url.href, `scheme ${url.protocol} is not http or https`);
    }
    if (url.username !== "" || url.password !== "") {
      throw new PageFetchError("blocked_credentials", url.href, "URLs with a user name or password are refused");
    }
    const port = url.port === "" ? (url.protocol === "https:" ? 443 : 80) : Number(url.port);
    if (!this.allowedPorts.has(port)) throw new PageFetchError("blocked_port", url.href, `port ${port} is not allowed`);

    const host = url.hostname.startsWith("[") ? url.hostname.slice(1, -1) : url.hostname;
    let addresses: string[];
    if (isIP(host) !== 0) {
      addresses = [host];
    } else {
      try {
        addresses = await this.resolveHost(host);
      } catch (error) {
        throw new PageFetchError("dns_failed", url.href, `could not resolve ${host}: ${(error as Error).message}`);
      }
      if (addresses.length === 0) throw new PageFetchError("dns_failed", url.href, `${host} has no addresses`);
    }
    const blocked = addresses.find((address) => !isPublicIpAddress(address));
    if (blocked !== undefined) {
      throw new PageFetchError("blocked_address", url.href, `${host} resolves to non-public address ${blocked}`);
    }
    return addresses[0]!;
  }

  private async send(url: URL, address: string, total: AbortSignal) {
    const signal = AbortSignal.any([total, AbortSignal.timeout(this.requestTimeoutMs)]);
    try {
      return await this.transport({
        url,
        address,
        headers: {
          "user-agent": this.userAgent,
          accept: "text/html,application/xhtml+xml,application/pdf,text/plain;q=0.9,*/*;q=0.1",
          "accept-encoding": "gzip, deflate, br",
        },
        maxBytes: this.maxBytes,
        signal,
      });
    } catch (error) {
      if (error instanceof TransportBodyTooLargeError) {
        throw new PageFetchError("too_large", url.href, `body exceeds ${this.maxBytes} bytes`);
      }
      if (signal.aborted) throw new PageFetchError("timeout", url.href, "request timed out");
      throw new PageFetchError("network_error", url.href, (error as Error).message);
    }
  }
}
