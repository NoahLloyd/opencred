import { timingSafeEqual } from "node:crypto";
import { corsHeaders, jsonResponse } from "./http";
import { handleMcpPost, mcpParseError } from "./mcp";
import { processPendingWork } from "./cron";
import { whoAmI } from "./github-sign-in";
import { getClaimEvidence, getMaintainerFlags, listContributions, listOpenWork, listSpotChecks, submitContribution, type ApiContext, type ApiResult } from "./service";
import { StorageNotConfiguredError } from "./store";

/** Largest request body the API reads: contributions carry URLs and short quotes, never page text. */
export const MAX_BODY_BYTES = 1_000_000;

const READ_CORS = corsHeaders("GET, OPTIONS");
const WRITE_CORS = corsHeaders("GET, POST, OPTIONS");
const MCP_CORS = corsHeaders("POST, OPTIONS");

async function readJson(request: Request): Promise<{ ok: true; value: unknown } | { ok: false; status: number; error: string }> {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return { ok: false, status: 413, error: "Body is larger than " + MAX_BODY_BYTES + " bytes" };
  try {
    return { ok: true, value: JSON.parse(text) };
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
  if (!body.ok) return jsonResponse(body.status === 400 ? mcpParseError() : { error: body.error }, body.status, MCP_CORS);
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
