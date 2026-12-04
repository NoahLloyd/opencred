import type { Identity } from "./identity.js";
import type {
  ClaimContext,
  ClaimEvidence,
  ContributionEnvelope,
  DocumentContext,
  DocumentText,
  MethodResponse,
  PersonDocuments,
  StoredContribution,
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
  /** The contributor's key. It is sent only by the calls that act as the contributor (see OpencredApi). */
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

interface RequestOptions {
  method?: string;
  body?: string;
  /** The key to send. Absent means the request is anonymous. */
  key?: string;
  accept?: string;
}

/**
 * A thin client for the opencred contribution API. Reads are anonymous: the contributor's key is
 * sent only to ask whose it is (whoami), to take a judging assignment (judgingWork) and to submit.
 * The API stores a judging assignment for any request to /api/work that carries a key, so merely
 * listing work must never send one.
 */
export class OpencredApi {
  private readonly baseUrl: string;
  private readonly identity?: Pick<Identity, "key">;
  private readonly fetchImpl: FetchLike;

  constructor(options: ApiOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.identity = options.identity;
    this.fetchImpl = options.fetch ?? (globalThis.fetch as FetchLike);
  }

  private async send(path: string, options: RequestOptions): Promise<{ response: Response; text: string }> {
    const headers: Record<string, string> = { Accept: options.accept ?? "application/json" };
    if (options.key) headers.Authorization = "Bearer " + options.key;
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    let response: Response;
    try {
      response = await this.fetchImpl(this.baseUrl + path, { method: options.method ?? "GET", headers, body: options.body });
    } catch (error) {
      throw new ApiError("cannot reach " + this.baseUrl + ": " + (error as Error).message, 0, null);
    }
    const text = await response.text();
    if (!response.ok) {
      let body: unknown = null;
      try {
        body = text.length > 0 ? JSON.parse(text) : null;
      } catch {
        body = { error: text.slice(0, 400) };
      }
      const lines = errorLines(body);
      throw new ApiError(this.baseUrl + path + " answered " + response.status + (lines.length > 0 ? ": " + lines.join("; ") : ""), response.status, body);
    }
    return { response, text };
  }

  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const { text } = await this.send(path, options);
    try {
      return (text.length > 0 ? JSON.parse(text) : null) as T;
    } catch {
      throw new ApiError(this.baseUrl + path + " did not answer with JSON: " + text.slice(0, 200), 200, null);
    }
  }

  private contributorKey(): string {
    if (!this.identity?.key) throw new Error("this request acts as the contributor and needs their key");
    return this.identity.key;
  }

  /** Open work, most needed first, asked anonymously: no judging assignment is drawn or stored. */
  work(limit: number): Promise<WorkResponse> {
    return this.request<WorkResponse>("/api/work?" + new URLSearchParams({ limit: String(limit) }).toString());
  }

  /**
   * Open work asked as the contributor, for a contributor who has chosen to judge: the answer
   * carries their random judging assignment (which the API stores) and the claims they worked on.
   */
  judgingWork(limit: number): Promise<WorkResponse> {
    return this.request<WorkResponse>("/api/work?" + new URLSearchParams({ limit: String(limit) }).toString(), { key: this.contributorKey() });
  }

  /** The account a key belongs to, as the API sees it. */
  whoami(key?: string): Promise<WhoAmI> {
    return this.request<WhoAmI>("/api/auth/whoami", { key: key ?? this.contributorKey() });
  }

  claim(claimId: string): Promise<ClaimContext> {
    return this.request<ClaimContext>("/api/claims/" + encodeURIComponent(claimId));
  }

  /** The criteria contributions one account has submitted for a claim, newest first. Public; sends no key. */
  async criteriaBy(contributor: string, claimId: string): Promise<StoredContribution[]> {
    const query = new URLSearchParams({ kind: "criteria", contributor, claim_id: claimId, limit: "100" });
    const listed = await this.request<{ contributions?: StoredContribution[] }>("/api/contributions?" + query.toString());
    return Array.isArray(listed.contributions) ? listed.contributions : [];
  }

  /** The pooled evidence every judge of the claim sees, with notes hidden where they failed their check. */
  claimEvidence(claimId: string): Promise<ClaimEvidence> {
    return this.request<ClaimEvidence>("/api/claims/" + encodeURIComponent(claimId) + "/evidence");
  }

  /** A document, the tracked people who speak in it, and whether opencred holds its text. */
  document(documentId: string): Promise<DocumentContext> {
    return this.request<DocumentContext>("/api/documents/" + encodeURIComponent(documentId));
  }

  /** A person's record and the documents already on their source list. */
  personDocuments(personId: string): Promise<PersonDocuments> {
    return this.request<PersonDocuments>("/api/documents?" + new URLSearchParams({ person_id: personId }).toString());
  }

  /**
   * opencred's archived text of a document: the text extraction quotes are checked against. Null
   * when opencred has not archived the document (404). One response carries a bounded part of a
   * long text; `truncated` says so and `chars` is the length of the whole.
   */
  async documentText(documentId: string): Promise<DocumentText | null> {
    let sent;
    try {
      sent = await this.send("/api/documents/" + encodeURIComponent(documentId) + "/text", { accept: "text/plain" });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
    const header = (name: string) => sent.response.headers.get(name);
    const chars = Number(header("X-Opencred-Text-Chars"));
    return {
      text: sent.text,
      chars: Number.isFinite(chars) && chars > 0 ? chars : sent.text.length,
      truncated: header("X-Opencred-Text-Truncated") === "true",
      sha256: header("X-Opencred-Text-Sha256"),
    };
  }

  /** The method the site accepts contributions under, with every file its version is computed over. */
  method(): Promise<MethodResponse> {
    return this.request<MethodResponse>("/api/method?files=1");
  }

  submit(contribution: ContributionEnvelope): Promise<StoredContribution> {
    return this.request<StoredContribution>("/api/contributions", { method: "POST", body: JSON.stringify(contribution), key: this.contributorKey() });
  }
}
