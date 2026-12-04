import { apiContextFromEnvironment } from "@/lib/contributions/context";
import { documentsPreflight, handleDocumentGet } from "@/lib/contributions/documents";

export function OPTIONS() {
  return documentsPreflight();
}

export async function GET(_request: Request, context: RouteContext<"/api/documents/[id]">) {
  const { id } = await context.params;
  return handleDocumentGet(apiContextFromEnvironment(), id);
}
