import { apiContextFromEnvironment } from "@/lib/contributions/context";
import { handleSessionRotateKey } from "@/lib/contributions/web-session";

export function POST(request: Request) {
  return handleSessionRotateKey(request, apiContextFromEnvironment());
}
