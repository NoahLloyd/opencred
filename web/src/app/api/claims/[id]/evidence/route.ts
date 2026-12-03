import { apiContextFromEnvironment } from "@/lib/contributions/context";
import { handleClaimEvidenceGet, preflight } from "@/lib/contributions/handlers";

export async function OPTIONS() {
  return preflight("GET, OPTIONS");
}

export async function GET(_request: Request, context: RouteContext<"/api/claims/[id]/evidence">) {
  const { id } = await context.params;
  return handleClaimEvidenceGet(apiContextFromEnvironment(), id);
}
