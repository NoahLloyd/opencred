import { apiContextFromEnvironment } from "@/lib/contributions/context";
import { handleSpotChecksGet } from "@/lib/contributions/handlers";

export async function GET(request: Request) {
  return handleSpotChecksGet(request, apiContextFromEnvironment());
}
