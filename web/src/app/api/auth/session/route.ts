import { apiContextFromEnvironment } from "@/lib/contributions/context";
import { handleSessionRead } from "@/lib/contributions/web-session";

export function GET(request: Request) {
  return handleSessionRead(request, apiContextFromEnvironment());
}
