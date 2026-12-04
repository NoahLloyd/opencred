import { apiContextFromEnvironment } from "@/lib/contributions/context";
import { documentsPreflight, handleDocumentsGet } from "@/lib/contributions/documents";

export function OPTIONS() {
  return documentsPreflight();
}

export function GET(request: Request) {
  return handleDocumentsGet(request, apiContextFromEnvironment());
}
