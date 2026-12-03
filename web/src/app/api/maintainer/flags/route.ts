import { apiContextFromEnvironment } from "@/lib/contributions/context";
import { handleMaintainerFlagsGet } from "@/lib/contributions/handlers";

export async function GET(request: Request) {
  return handleMaintainerFlagsGet(request, apiContextFromEnvironment());
}
