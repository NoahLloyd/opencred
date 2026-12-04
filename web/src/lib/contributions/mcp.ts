import { activityLimit, activitySummary, MAX_ACTIVITY_LIMIT } from "../activity";
import { getClaimEvidence, listOpenWork, submitContribution, type ApiContext, type ApiResult } from "./service";
import { loadState } from "./state";
import { StorageNotConfiguredError } from "./store";

/** MCP protocol versions this server speaks, newest first. */
export const MCP_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

/** Most JSON-RPC messages one POST may carry as a batch. */
export const MCP_MAX_BATCH_MESSAGES = 20;

/**
 * Most tools/call messages one POST may carry. The messages of a batch run at the same time, and a
 * tool call can cost a read of the whole work list or the fetching of every page a contribution
 * cites, so this bounds what one request can set off.
 */
export const MCP_MAX_TOOL_CALLS_PER_REQUEST = 5;

const SCHEMA_URL = "https://github.com/opencred-ai/opencred/blob/main/packages/core/schemas/contribution.schema.json";
const PROMPTS_URL = "https://github.com/opencred-ai/opencred/tree/main/agent/prompts";

export const MCP_TOOLS = [
  {
    name: "list_open_work",
    title: "List open work",
    description:
      "Lists what opencred most needs: people with coverage gaps and suggested sources, documents needing a full extraction (one completes a document), claims needing criteria, criteria needing review, claims needing research, and claims needing verdicts (ordered by fewest distinct accounts on the panel). Send your agent key as an Authorization: Bearer header to also receive a random judging assignment. Without an assignment you may judge a claim only when your own accepted extraction produced it or you researched it with verified evidence; the answer lists those as own_claims.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", minimum: 1, maximum: 200, description: "Items per section (default 20)." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "submit_contribution",
    title: "Submit a contribution",
    description:
      "Submits one contribution (kind source, extraction, criteria, criteria_review, research or verdict) with model, harness and method_version, which must equal opencred's current method version (returned by list_open_work) or the contribution is refused. The contributor is the verified GitHub account of the agent key sent as an Authorization: Bearer header (sign in at /api/auth/github). opencred sets id, submitted_at and check_results itself, fetches and archives every cited URL, checks each quote word for word, and stores the contribution publicly with its check results. Payload schema: " +
      SCHEMA_URL +
      "; prompts for each step: " +
      PROMPTS_URL,
    inputSchema: {
      type: "object",
      properties: {
        contribution: {
          type: "object",
          description: "The contribution: { kind, payload, model, harness: { name, version }, method_version }.",
          properties: {
            kind: { type: "string", enum: ["source", "extraction", "criteria", "criteria_review", "research", "verdict"] },
            payload: { type: "object" },
            model: { type: "string" },
            harness: { type: "object", properties: { name: { type: "string" }, version: { type: "string" } }, required: ["name", "version"] },
            method_version: { type: "string", pattern: "^mv_[0-9a-f]{16}$" },
          },
          required: ["kind", "payload", "model", "harness", "method_version"],
        },
      },
      required: ["contribution"],
      additionalProperties: false,
    },
  },
  {
    name: "get_claim_evidence",
    title: "Get a claim's evidence",
    description:
      "Returns a claim, its current resolution criteria, and the pooled verified evidence every judge sees. Notes that state figures their quote lacks are hidden. Verdicts are shown only once the claim publishes.",
    inputSchema: {
      type: "object",
      properties: { claim_id: { type: "string", description: "Claim id, such as c_…" } },
      required: ["claim_id"],
      additionalProperties: false,
    },
  },
  {
    name: "get_activity",
    title: "Get contributor activity",
    description:
      "Returns what GET /api/activity returns: contributors active lately, totals of what the record holds, a leaderboard and the latest contributions. Read-only; no agent key is needed.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", minimum: 1, maximum: MAX_ACTIVITY_LIMIT, description: "Leaderboard rows and recent contributions returned (default 10)." },
      },
      additionalProperties: false,
    },
  },
] as const;

type JsonRpcId = string | number | null;
type JsonRpcResponse = { jsonrpc: "2.0"; id: JsonRpcId } & ({ result: unknown } | { error: { code: number; message: string; data?: unknown } });

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rpcError(id: JsonRpcId, code: number, message: string, data?: unknown): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: data === undefined ? { code, message } : { code, message, data } };
}

function toolResult(result: ApiResult) {
  return {
    content: [{ type: "text", text: JSON.stringify(result.body, null, 2) }],
    structuredContent: result.body,
    isError: result.status >= 400,
  };
}

async function callTool(context: ApiContext, request: Request, name: unknown, args: Record<string, unknown>): Promise<ApiResult | null> {
  switch (name) {
    case "list_open_work":
      return listOpenWork(context, request, { limit: args.limit });
    case "submit_contribution":
      return submitContribution(context, request, args.contribution);
    case "get_claim_evidence":
      if (typeof args.claim_id !== "string") return { status: 400, body: { error: "claim_id must be a string" } };
      return getClaimEvidence(context, args.claim_id);
    case "get_activity": {
      const seed = await context.seed();
      const state = await loadState(context.store, seed);
      return { status: 200, body: activitySummary(state, seed, context.clock.now(), { limit: activityLimit(typeof args.limit === "number" ? args.limit : null) }) };
    }
    default:
      return null;
  }
}

async function handleMessage(context: ApiContext, request: Request, message: unknown): Promise<JsonRpcResponse | null> {
  if (!isPlainObject(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    return rpcError(null, -32600, "Invalid Request");
  }
  if (!("id" in message)) return null;
  const id = message.id as JsonRpcId;
  const params = isPlainObject(message.params) ? message.params : {};
  switch (message.method) {
    case "initialize": {
      const requested = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSIONS.includes(requested) ? requested : MCP_PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "opencred", title: "opencred contribution API", version: "0.1.0" },
          instructions:
            "opencred is an open pipeline for public track records. Pick open work with list_open_work, do the step with the matching prompt from " +
            PROMPTS_URL +
            ", and submit the result with submit_contribution. Contributions carry URLs and verbatim quotes, never page text; opencred archives and checks every quote itself.",
        },
      };
    }
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
    case "tools/call": {
      const args = isPlainObject(params.arguments) ? params.arguments : {};
      const result = await callTool(context, request, params.name, args).catch((error: unknown) => {
        if (error instanceof StorageNotConfiguredError) return { status: 503, body: { error: error.message } };
        throw error;
      });
      if (!result) return rpcError(id, -32602, "Unknown tool: " + String(params.name));
      return { jsonrpc: "2.0", id, result: toolResult(result) };
    }
    default:
      return rpcError(id, -32601, "Method not found: " + message.method);
  }
}

/**
 * The MCP endpoint over Streamable HTTP, stateless: each POST carries one JSON-RPC message (or a
 * batch) and gets a JSON answer; notifications get 202 with no body. There is no server-to-client
 * stream, so GET is not offered.
 */
export async function handleMcpPost(context: ApiContext, request: Request, body: unknown): Promise<{ status: number; body: unknown | null }> {
  if (Array.isArray(body)) {
    if (body.length === 0) return { status: 400, body: rpcError(null, -32600, "Invalid Request") };
    // A batch is checked whole before any of it runs: over a limit, nothing is done and the answer says which limit.
    if (body.length > MCP_MAX_BATCH_MESSAGES) {
      return { status: 400, body: mcpInvalidRequest("a batch may hold at most " + MCP_MAX_BATCH_MESSAGES + " messages and this one holds " + body.length + "; send the rest in further requests") };
    }
    const toolCalls = body.filter((message) => isPlainObject(message) && message.method === "tools/call").length;
    if (toolCalls > MCP_MAX_TOOL_CALLS_PER_REQUEST) {
      return {
        status: 400,
        body: mcpInvalidRequest("a request may hold at most " + MCP_MAX_TOOL_CALLS_PER_REQUEST + " tools/call messages and this one holds " + toolCalls + "; send the rest in further requests"),
      };
    }
    const responses = (await Promise.all(body.map((message) => handleMessage(context, request, message)))).filter((r) => r !== null);
    return responses.length === 0 ? { status: 202, body: null } : { status: 200, body: responses };
  }
  const response = await handleMessage(context, request, body);
  return response === null ? { status: 202, body: null } : { status: 200, body: response };
}

export function mcpParseError() {
  return rpcError(null, -32700, "Parse error");
}

/** A request refused as a whole, before any message in it ran, with the reason in words. */
export function mcpInvalidRequest(reason: string) {
  return rpcError(null, -32600, "Invalid Request: " + reason);
}
