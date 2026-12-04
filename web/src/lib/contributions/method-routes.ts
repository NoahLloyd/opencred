import { SITE_URL } from "../site";
import { methodIndex, methodPrompt, methodStepNames, servedOutputSchema } from "./method";

/** The method files change only with a deployment, so they may be cached briefly; they are public. */
const METHOD_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "public, max-age=300",
};

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body, null, 2) + "\n", { status, headers: { ...METHOD_HEADERS, "Content-Type": "application/json; charset=utf-8" } });
}

function notFound(what: string): Response {
  return json({ error: what + " not found", steps: methodStepNames() }, 404);
}

export function methodPreflight(): Response {
  return new Response(null, { status: 204, headers: METHOD_HEADERS });
}

/** GET /api/method[?files=1] */
export function handleMethodGet(request: Request): Response {
  const files = ["1", "true"].includes(new URL(request.url).searchParams.get("files") ?? "");
  return json(methodIndex(SITE_URL, { files }), 200);
}

/** GET /api/method/prompts/<step>.md: the step's prompt as the plain file. */
export function handleMethodPromptGet(file: string): Response {
  const prompt = file.endsWith(".md") ? methodPrompt(file.slice(0, -".md".length)) : null;
  if (prompt === null) return notFound("Prompt " + JSON.stringify(file));
  return new Response(prompt, { status: 200, headers: { ...METHOD_HEADERS, "Content-Type": "text/markdown; charset=utf-8" } });
}

/** GET /api/method/schemas/<step>.schema.json: the step's output schema with every definition it uses included. */
export function handleMethodSchemaGet(file: string): Response {
  const schema = file.endsWith(".schema.json") ? servedOutputSchema(SITE_URL, file.slice(0, -".schema.json".length)) : null;
  if (schema === null) return notFound("Schema " + JSON.stringify(file));
  return new Response(JSON.stringify(schema, null, 2) + "\n", { status: 200, headers: { ...METHOD_HEADERS, "Content-Type": "application/schema+json; charset=utf-8" } });
}
