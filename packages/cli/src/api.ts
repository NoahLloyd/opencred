import type { Identity } from "./identity.js";
import type {
  ClaimContext,
  ClaimEvidence,
  ContributionEnvelope,
  StoredContribution,
  SubjectsIndex,
  WhoAmI,
  WorkResponse,
} from "./types.js";

/** The public site; `--api` or OPENCRED_API_URL points the CLI at a local dev server instead. */
export const DEFAULT_API_BASE_URL = "https://opencred.ai";

export type FetchLike = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<Response>;

export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

export interface ApiOptions {
  baseUrl: string;
  identity?: Pick<Identity, "key">;
  fetch?: FetchLike;
}

function errorLines(body: unknown): string[] {
  if (typeof body !== "object" || body === null) return [];
  const record = body as { error?: unknown; errors?: unknown };
  const lines: string[] = [];
  if (typeof record.error === "string") lines.push(record.error);
  if (Array.isArray(record.errors)) {
    for (const entry of record.errors) {
      if (typeof entry === "string") lines.push(entry);
      else if (typeof entry === "object" && entry !== null) {
        const detail = entry as { path?: unknown; message?: unknown };
        lines.push(String(detail.path ?? "/") + " " + String(detail.message ?? ""));
      }
    }
  }
  return lines;
}

/** A thin client for the opencred contribution API: work, claim context, evidence, submit. */
export class OpencredApi {
  private readonly baseUrl: string;
  private readonly identity?: Pick<Identity, "key">;
  private readonly fetchImpl: FetchLike;

  constructor(options: ApiOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.identity = options.identity;
    this.fetchImpl = options.fetch ?? (globalThis.fetch as FetchLike);
  }

  private headers(identity: Pick<Identity, "key"> | undefined): Record<string, string> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (identity?.key) headers.Authorization = "Bearer " + identity.key;
    return headers;
  }

  private async request<T>(path: string, init: { method?: string; body?: string; identity?: Pick<Identity, "key"> } = {}): Promise<T> {
    const headers = this.headers(init.identity ?? this.identity);
    if (init.body !== undefined) headers["Content-Type"] = "application/json";
    let response: Response;
    try {
      response = await this.fetchImpl(this.baseUrl + path, { method: init.method ?? "GET", headers, body: init.body });
    } catch (error) {
      throw new ApiError("cannot reach " + this.baseUrl + ": " + (error as Error).message, 0, null);
    }
    const text = await response.text();
    let body: unknown = null;
    try {
      body = text.length > 0 ? JSON.parse(text) : null;
    } catch {
      body = { error: text.slice(0, 400) };
    }
    if (!response.ok) {
      const lines = errorLines(body);
      throw new ApiError(
        this.baseUrl + path + " answered " + response.status + (lines.length > 0 ? ": " + lines.join("; ") : ""),
        response.status,
        body
      );
    }
    return body as T;
  }

  /** Open work, most needed first. Asked with a contributor's key, it includes their random judging assignment. */
  work(limit: number): Promise<WorkResponse> {
    return this.request<WorkResponse>("/api/work?" + new URLSearchParams({ limit: String(limit) }).toString());
  }

  /** The account a key belongs to, as the API sees it. */
  whoami(key?: string): Promise<WhoAmI> {
    return this.request<WhoAmI>("/api/auth/whoami", key ? { identity: { key } } : {});
  }

  claim(claimId: string): Promise<ClaimContext> {
    return this.request<ClaimContext>("/api/claims/" + encodeURIComponent(claimId));
  }

  /** The pooled evidence every judge of the claim sees, with notes hidden where they failed their check. */
  claimEvidence(claimId: string): Promise<ClaimEvidence> {
    return this.request<ClaimEvidence>("/api/claims/" + encodeURIComponent(claimId) + "/evidence");
  }

  /** The site's public index, used only to name people that records refer to by id. */
  subjects(): Promise<SubjectsIndex> {
    return this.request<SubjectsIndex>("/api/subjects");
  }

  submit(contribution: ContributionEnvelope): Promise<StoredContribution> {
    return this.request<StoredContribution>("/api/contributions", { method: "POST", body: JSON.stringify(contribution) });
  }
}
