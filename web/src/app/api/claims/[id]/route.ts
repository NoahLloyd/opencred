import { getClaimContext } from "@/lib/contributions/claim-context";
import { apiContextFromEnvironment } from "@/lib/contributions/context";
import { preflight } from "@/lib/contributions/handlers";
import { corsHeaders, jsonResponse } from "@/lib/contributions/http";

const READ_CORS = corsHeaders("GET, OPTIONS");

export async function OPTIONS() {
  return preflight("GET, OPTIONS");
}

export async function GET(_request: Request, context: RouteContext<"/api/claims/[id]">) {
  const { id } = await context.params;
  const result = await getClaimContext(apiContextFromEnvironment(), id);
  return jsonResponse(result.body, result.status, READ_CORS);
}
