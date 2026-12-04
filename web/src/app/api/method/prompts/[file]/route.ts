import { handleMethodPromptGet, methodPreflight } from "@/lib/contributions/method-routes";

export function OPTIONS() {
  return methodPreflight();
}

export async function GET(_request: Request, context: RouteContext<"/api/method/prompts/[file]">) {
  const { file } = await context.params;
  return handleMethodPromptGet(file);
}
