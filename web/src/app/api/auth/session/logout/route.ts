import { handleSessionLogout } from "@/lib/contributions/web-session";

export function POST(request: Request) {
  return handleSessionLogout(request);
}
