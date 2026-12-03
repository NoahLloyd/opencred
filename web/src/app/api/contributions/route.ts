import { apiContextFromEnvironment } from "@/lib/contributions/context";
import { handleContributionsGet, handleContributionsPost, preflight } from "@/lib/contributions/handlers";

export const maxDuration = 300;

export async function OPTIONS() {
  return preflight("GET, POST, OPTIONS");
}

export async function GET(request: Request) {
  return handleContributionsGet(request, apiContextFromEnvironment());
}

export async function POST(request: Request) {
  return handleContributionsPost(request, apiContextFromEnvironment());
}
