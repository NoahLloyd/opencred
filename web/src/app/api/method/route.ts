import { handleMethodGet, methodPreflight } from "@/lib/contributions/method-routes";

export function OPTIONS() {
  return methodPreflight();
}

export function GET(request: Request) {
  return handleMethodGet(request);
}
