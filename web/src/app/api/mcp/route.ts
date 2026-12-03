import { apiContextFromEnvironment } from "@/lib/contributions/context";
import { handleMcpGet, handleMcpRequest, preflight } from "@/lib/contributions/handlers";

export const maxDuration = 300;

export async function OPTIONS() {
  return preflight("POST, OPTIONS");
}

export async function GET() {
  return handleMcpGet();
}

export async function POST(request: Request) {
  return handleMcpRequest(request, apiContextFromEnvironment());
}
