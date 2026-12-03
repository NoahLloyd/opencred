import { systemClock, type VerifierClock } from "./clock.js";
import { HostRateLimiter } from "./rate-limit.js";

export const WAYBACK_ENDPOINT = "https://web.archive.org";
export const DEFAULT_WAYBACK_POLL_INTERVAL_MS = 5_000;
export const DEFAULT_WAYBACK_MAX_POLLS = 24;
export const DEFAULT_WAYBACK_REQUEST_INTERVAL_MS = 5_000;
export const DEFAULT_WAYBACK_TIMEOUT_MS = 60_000;

/**
 * Hosts where Wayback snapshots are known not to work, so none is requested. Empty: no host has been
 * shown to fail yet. Operators add hosts with OPENCRED_SNAPSHOT_SKIP_HOSTS (see parseHostList).
 */
export const DEFAULT_SNAPSHOT_SKIP_HOSTS: readonly string[] = [];

/** Reads a comma-separated host list such as "x.com, .example.org": trimmed, lowercased, leading "*." or "." and empty entries dropped. */
export function parseHostList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase().replace(/^\*?\./, "").replace(/\.$/, ""))
    .filter((host) => host.length > 0);
}

/** True when the URL's host is one of `hosts` or a subdomain of one; false for a URL that does not parse. */
export function hostMatches(url: string, hosts: readonly string[]): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return false;
  }
  return hosts.some((entry) => host === entry || host.endsWith("." + entry));
}

export type WaybackSnapshotOutcome ={ status: "saved"; archive_url: string } | { status: "failed"; error: string };

/** Asks a public web archive to capture a URL now. Never throws; failures come back as an outcome. */
export interface SnapshotRequester {
  requestSnapshot(url: string): Promise<WaybackSnapshotOutcome>;
}

/** Internet Archive S3-style API keys (https://archive.org/account/s3.php). */
export interface WaybackCredentials {
  accessKey: string;
  secretKey: string;
}

export interface WaybackClientOptions {
  /** Defaults to globalThis.fetch. Requests only ever go to `endpoint`. */
  fetch?: typeof globalThis.fetch;
  clock?: VerifierClock;
  /** With keys, captures use the Save Page Now 2 API; without, the anonymous /save/<url> request. */
  credentials?: WaybackCredentials | null;
  endpoint?: string;
  pollIntervalMs?: number;
  maxPolls?: number;
  /** Minimum gap between two capture requests. */
  requestIntervalMs?: number;
  timeoutMs?: number;
}

const SNAPSHOT_PATH = /\/web\/(\d{14})\/(.+)$/;

/**
 * Wayback Machine "Save Page Now" client. With credentials it sends an SPN2 capture request and polls
 * its job status until the capture succeeds, fails, or maxPolls is reached; the result is the
 * snapshot URL `<endpoint>/web/<timestamp>/<original_url>`. Without credentials it sends the anonymous
 * `GET /save/<url>` and reads the snapshot URL from the redirect or Content-Location header.
 */
export class WaybackClient implements SnapshotRequester {
  private readonly fetchFn: typeof globalThis.fetch;
  private readonly clock: VerifierClock;
  private readonly credentials: WaybackCredentials | null;
  private readonly endpoint: string;
  private readonly pollIntervalMs: number;
  private readonly maxPolls: number;
  private readonly timeoutMs: number;
  private readonly limiter: HostRateLimiter;

  constructor(options: WaybackClientOptions = {}) {
    this.fetchFn = options.fetch ?? globalThis.fetch;
    this.clock = options.clock ?? systemClock;
    this.credentials = options.credentials ?? null;
    this.endpoint = (options.endpoint ?? WAYBACK_ENDPOINT).replace(/\/+$/, "");
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_WAYBACK_POLL_INTERVAL_MS;
    this.maxPolls = options.maxPolls ?? DEFAULT_WAYBACK_MAX_POLLS;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_WAYBACK_TIMEOUT_MS;
    this.limiter = new HostRateLimiter({ intervalMs: options.requestIntervalMs ?? DEFAULT_WAYBACK_REQUEST_INTERVAL_MS, clock: this.clock });
  }

  async requestSnapshot(url: string): Promise<WaybackSnapshotOutcome> {
    try {
      await this.limiter.acquire("wayback");
      return this.credentials ? await this.saveWithApi(url, this.credentials) : await this.saveAnonymously(url);
    } catch (error) {
      return { status: "failed", error: `Wayback request failed: ${(error as Error).message}` };
    }
  }

  private snapshotUrl(timestamp: string, originalUrl: string): string {
    return `${this.endpoint}/web/${timestamp}/${originalUrl}`;
  }

  private async request(path: string, init: RequestInit): Promise<Response> {
    return this.fetchFn(`${this.endpoint}${path}`, { ...init, redirect: "manual", signal: AbortSignal.timeout(this.timeoutMs) });
  }

  private async saveWithApi(url: string, credentials: WaybackCredentials): Promise<WaybackSnapshotOutcome> {
    const headers = { accept: "application/json", authorization: `LOW ${credentials.accessKey}:${credentials.secretKey}` };
    const response = await this.request("/save", {
      method: "POST",
      headers: { ...headers, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ url }).toString(),
    });
    if (!response.ok) return { status: "failed", error: `capture request returned HTTP ${response.status}` };
    const job = (await response.json()) as { job_id?: string; message?: string; status_ext?: string };
    if (!job.job_id) return { status: "failed", error: `capture refused: ${job.status_ext ?? job.message ?? "no job id"}` };

    for (let poll = 0; poll < this.maxPolls; poll++) {
      await this.clock.sleep(this.pollIntervalMs);
      const statusResponse = await this.request(`/save/status/${encodeURIComponent(job.job_id)}`, { method: "GET", headers });
      if (!statusResponse.ok) return { status: "failed", error: `status request returned HTTP ${statusResponse.status}` };
      const status = (await statusResponse.json()) as { status?: string; timestamp?: string; original_url?: string; status_ext?: string; message?: string };
      if (status.status === "success" && status.timestamp) return { status: "saved", archive_url: this.snapshotUrl(status.timestamp, status.original_url ?? url) };
      if (status.status !== "pending") return { status: "failed", error: `capture failed: ${status.status_ext ?? status.message ?? status.status ?? "unknown status"}` };
    }
    return { status: "failed", error: `capture still pending after ${this.maxPolls} status checks` };
  }

  private async saveAnonymously(url: string): Promise<WaybackSnapshotOutcome> {
    const response = await this.request(`/save/${url}`, { method: "GET", headers: { accept: "text/html" } });
    for (const header of ["location", "content-location"]) {
      const value = response.headers.get(header);
      if (value === null) continue;
      const location = new URL(value, this.endpoint);
      const match = SNAPSHOT_PATH.exec(location.pathname + location.search);
      if (match) return { status: "saved", archive_url: this.snapshotUrl(match[1]!, match[2]!) };
    }
    return { status: "failed", error: `anonymous capture returned HTTP ${response.status} without a snapshot location` };
  }
}
