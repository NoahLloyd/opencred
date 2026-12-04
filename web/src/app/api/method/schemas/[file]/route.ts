import { handleMethodSchemaGet, methodPreflight } from "@/lib/contributions/method-routes";

export function OPTIONS() {
  return methodPreflight();
}

export async function GET(_request: Request, context: RouteContext<"/api/method/schemas/[file]">) {
  const { file } = await context.params;
  return handleMethodSchemaGet(file);
}
