import { apiContextFromEnvironment } from "@/lib/contributions/context";
import { handleSignInCallback } from "@/lib/contributions/github-sign-in";

export function GET(request: Request) {
  return handleSignInCallback(request, apiContextFromEnvironment());
}
