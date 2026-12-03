import { apiContextFromEnvironment } from "@/lib/contributions/context";
import { handleWorkGet, preflight } from "@/lib/contributions/handlers";

export async function OPTIONS() {
  return preflight("GET, OPTIONS");
}

export async function GET(request: Request) {
  return handleWorkGet(request, apiContextFromEnvironment());
}
