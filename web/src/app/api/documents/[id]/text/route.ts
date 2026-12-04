import { apiContextFromEnvironment } from "@/lib/contributions/context";
import { documentsPreflight, handleDocumentTextGet } from "@/lib/contributions/documents";

export function OPTIONS() {
  return documentsPreflight();
}

export async function GET(request: Request, context: RouteContext<"/api/documents/[id]/text">) {
  const { id } = await context.params;
  return handleDocumentTextGet(request, apiContextFromEnvironment(), id);
}
