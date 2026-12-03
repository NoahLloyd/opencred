import { apiContextFromEnvironment } from "@/lib/contributions/context";
import { handleSignInStart } from "@/lib/contributions/github-sign-in";

export function GET(request: Request) {
  return handleSignInStart(request, apiContextFromEnvironment());
}
