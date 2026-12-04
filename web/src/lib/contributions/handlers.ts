import { timingSafeEqual } from "node:crypto";
import { corsHeaders, jsonResponse } from "./http";
import { handleMcpPost, mcpInvalidRequest, mcpParseError } from "./mcp";
import { processPendingWork } from "./cron";
import { whoAmI } from "./github-sign-in";
import { getClaimEvidence, getMaintainerFlags, listContributions, listOpenWork, listSpotChecks, submitContribution, type ApiContext, type ApiResult } from "./service";
import { StorageNotConfiguredError } from "./store";

/**
 * Largest request body the API reads, on every route that takes one: 1 MiB. Contributions carry
 * URLs and short quotes, never page text, and the verifier refuses a contribution over 1,000,000
 * characters of JSON (MAX_CONTRIBUTION_CHARS), which fits with room for an MCP envelope around it.
 */
export const MAX_BODY_BYTES = 1_048_576;

const READ_CORS = corsHeaders("GET, OPTIONS");
const WRITE_CORS = corsHeaders("GET, POST, OPTIONS");
const MCP_CORS = corsHeaders("POST, OPTIONS");

const TOO_LARGE = "Body is larger than " + MAX_BODY_BYTES + " bytes, the most this API reads";

/**
 * The request body as text, read no further than the limit. A request that declares a longer body
 * (Content-Length) is refused without reading any of it; one that declares none, or declares less
 * than it sends, is read chunk by chunk and refused, with the rest left unread, once it passes the
 * limit. Nothing larger than the limit is ever held in memory or parsed.
 */
export async function readBodyText(request: Request, maxBytes = MAX_BODY_BYTES): Promise<{ ok: true; text: string } | { ok: false }> {
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > maxBytes) return { ok: false };
  if (!request.body) return { ok: true, text: "" };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return { ok: false };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(bytes) };
}

async function readJson(request: Request): Promise<{ ok: true; value: unknown } | { ok: false; status: number; error: string }> {
  const body = await readBodyText(request);
  if (!body.ok) return { ok: false, status: 413, error: TOO_LARGE };
  try {
    return { ok: true, value: JSON.parse(body.text) };
  } catch {
    return { ok: false, status: 400, error: "Body is not valid JSON" };
  }
}

async function unlessUnconfigured(run: () => Promise<ApiResult>): Promise<ApiResult> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) return { status: 503, body: { error: error.message } };
    throw error;
  }
}

export function preflight(methods: string): Response {
  return new Response(null, { status: 204, headers: corsHeaders(methods) });
}

export async function handleContributionsGet(request: Request, context: ApiContext): Promise<Response> {
  const result = await listContributions(context, new URL(request.url).searchParams);
  return jsonResponse(result.body, result.status, WRITE_CORS);
}

export async function handleContributionsPost(request: Request, context: ApiContext): Promise<Response> {
  const body = await readJson(request);
  if (!body.ok) return jsonResponse({ error: body.error }, body.status, WRITE_CORS);
  const result = await unlessUnconfigured(() => submitContribution(context, request, body.value));
  return jsonResponse(result.body, result.status, WRITE_CORS);
}

export async function handleWorkGet(request: Request, context: ApiContext): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const result = await unlessUnconfigured(() => listOpenWork(context, request, { contributor: query.get("contributor"), limit: query.get("limit") }));
  return jsonResponse(result.body, result.status, READ_CORS);
}

const PRIVATE = { "Cache-Control": "no-store" };

export async function handleSpotChecksGet(request: Request, context: ApiContext): Promise<Response> {
  const result = await unlessUnconfigured(() => listSpotChecks(context, request));
  return jsonResponse(result.body, result.status, PRIVATE);
}

export async function handleMaintainerFlagsGet(request: Request, context: ApiContext): Promise<Response> {
  const result = await unlessUnconfigured(() => getMaintainerFlags(context, request));
  return jsonResponse(result.body, result.status, PRIVATE);
}

export async function handleWhoAmIGet(request: Request, context: ApiContext): Promise<Response> {
  const result = await whoAmI(request, context);
  return jsonResponse(result.body, result.status, READ_CORS);
}

export async function handleClaimEvidenceGet(context: ApiContext, claimId: string): Promise<Response> {
  const result = await getClaimEvidence(context, claimId);
  return jsonResponse(result.body, result.status, READ_CORS);
}

export async function handleMcpRequest(request: Request, context: ApiContext): Promise<Response> {
  const body = await readJson(request);
  if (!body.ok) return jsonResponse(body.status === 400 ? mcpParseError() : mcpInvalidRequest(body.error), body.status, MCP_CORS);
  const result = await handleMcpPost(context, request, body.value);
  if (result.body === null) return new Response(null, { status: result.status, headers: MCP_CORS });
  return jsonResponse(result.body, result.status, MCP_CORS);
}

export function handleMcpGet(): Response {
  return new Response(null, { status: 405, headers: { ...MCP_CORS, Allow: "POST, OPTIONS" } });
}

function bearerMatches(request: Request, secret: string): boolean {
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from("Bearer " + secret);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** The Railway cron service (web/scripts/run-cron.ts) calls this with "Authorization: Bearer $CRON_SECRET"; without CRON_SECRET configured it refuses every call. */
export async function handleCronGet(request: Request, context: ApiContext, secret: string | undefined): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  if (!secret) return jsonResponse({ error: "CRON_SECRET is not configured" }, 503, headers);
  if (!bearerMatches(request, secret)) return jsonResponse({ error: "Unauthorized" }, 401, headers);
  const result = await unlessUnconfigured(() => processPendingWork(context));
  return jsonResponse(result.body, result.status, headers);
}
