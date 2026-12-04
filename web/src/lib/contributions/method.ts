import { METHOD_PROMPTS_DIR, METHOD_SCHEMAS_DIR } from "@opencred/core";
import { CURRENT_METHOD_FILES } from "@opencred/core/current-method-files";
import { CURRENT_METHOD_VERSION } from "@opencred/core/current-method-version";

/**
 * The method the site was built with, served read-only so that an agent or an out-of-date CLI can
 * fetch the exact prompts and schemas the deployed site checks contributions against, instead of
 * GitHub's main branch (which can be ahead of the deployment).
 *
 * The files come from @opencred/core/current-method-files, written by the same build step as
 * CURRENT_METHOD_VERSION from the same checkout, and are compiled into the server bundle: nothing is
 * read from disk at run time, so there is nothing for the bundler to trace or the deployment to lose.
 */
export interface MethodFile {
  path: string;
  content: string;
}

type JsonObject = Record<string, unknown>;

const FILES = new Map<string, string>(CURRENT_METHOD_FILES.map((file) => [file.path, file.content]));
const STEP_NAME = /^[a-z][a-z0-9_]*$/;

/** Every file the method version is computed over, sorted by path. */
export function methodFiles(): readonly MethodFile[] {
  return CURRENT_METHOD_FILES;
}

/** The steps that have a prompt: the six contribution kinds and any reviewer-slot prompt. */
export function methodStepNames(): string[] {
  const names: string[] = [];
  for (const path of FILES.keys()) {
    if (!path.startsWith(METHOD_PROMPTS_DIR + "/") || !path.endsWith(".md")) continue;
    const name = path.slice(METHOD_PROMPTS_DIR.length + 1, -".md".length);
    if (STEP_NAME.test(name)) names.push(name);
  }
  return names.sort();
}

/** A step's prompt file, or null when there is no such step. */
export function methodPrompt(step: string): string | null {
  return STEP_NAME.test(step) ? (FILES.get(METHOD_PROMPTS_DIR + "/" + step + ".md") ?? null) : null;
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Keywords whose value is data, not a schema: copied as they are and never searched for references. */
const DATA_KEYWORDS = new Set(["const", "enum", "default", "examples"]);

function pointerTarget(document: JsonObject, pointer: string, reference: string): unknown {
  let node: unknown = document;
  for (const raw of pointer.split("/").slice(1)) {
    const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (!isObject(node) || !(key in node)) throw new Error("schema reference " + reference + " points at nothing");
    node = node[key];
  }
  return node;
}

/**
 * Rewrites a schema so that every `$ref` points inside it. The schemas in the repository refer to
 * each other by `$id` (URLs that are identifiers and are not served anywhere); this copies every
 * definition a schema reaches into one `$defs` object, so the result can be used on its own.
 */
export function inlineSchemaReferences(root: JsonObject, documents: readonly JsonObject[]): JsonObject {
  const byId = new Map<string, JsonObject>();
  for (const document of documents) {
    if (typeof document.$id === "string") byId.set(document.$id, document);
  }
  const names = new Map<string, string>();
  const taken = new Set<string>();
  const defs: JsonObject = {};

  const nameFor = (documentId: string, pointer: string): string => {
    const file = (documentId.split("/").pop() ?? "schema").replace(/\.schema\.json$|\.json$/, "").replace(/[^A-Za-z0-9]+/g, "_");
    const last = pointer.split("/").pop() ?? "";
    const base = (last || file).replace(/[^A-Za-z0-9_]+/g, "_");
    let name = base;
    if (taken.has(name)) name = file + "_" + base;
    for (let n = 2; taken.has(name); n++) name = file + "_" + base + "_" + n;
    taken.add(name);
    return name;
  };

  const rewrite = (node: unknown, baseId: string, isDocumentRoot: boolean): unknown => {
    if (Array.isArray(node)) return node.map((item) => rewrite(item, baseId, false));
    if (!isObject(node)) return node;
    const out: JsonObject = {};
    for (const [key, value] of Object.entries(node)) {
      // A whole document copied into $defs loses its own identity and definitions: its references
      // are rewritten to the shared $defs, so nothing points at them any more.
      if (isDocumentRoot && (key === "$id" || key === "$schema" || key === "$defs")) continue;
      if (key === "$ref" && typeof value === "string") {
        const resolved = new URL(value, baseId);
        const pointer = decodeURIComponent(resolved.hash.replace(/^#/, ""));
        resolved.hash = "";
        const documentId = resolved.href;
        const document = byId.get(documentId);
        if (!document) throw new Error("schema reference " + value + " names a schema that is not a method file: " + documentId);
        const id = documentId + "#" + pointer;
        let name = names.get(id);
        if (name === undefined) {
          name = nameFor(documentId, pointer);
          names.set(id, name);
          defs[name] = null;
          defs[name] = rewrite(pointerTarget(document, pointer, value), documentId, pointer === "");
        }
        out.$ref = "#/$defs/" + name;
      } else if (DATA_KEYWORDS.has(key)) {
        out[key] = value;
      } else {
        out[key] = rewrite(value, baseId, false);
      }
    }
    return out;
  };

  const rootId = typeof root.$id === "string" ? root.$id : "urn:opencred:schema";
  if (!byId.has(rootId)) byId.set(rootId, root);
  // The root's own definitions are copied into the shared $defs as they are reached, like any other.
  const rest = Object.fromEntries(Object.entries(root).filter(([key]) => key !== "$defs"));
  const rewritten = rewrite(rest, rootId, false) as JsonObject;
  return { ...rewritten, $defs: Object.fromEntries(Object.entries(defs).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) };
}

const selfContained = new Map<string, JsonObject | null>();

/**
 * A step's output schema with every definition it uses included, or null when there is no such
 * step. `$id` is left out: the caller sets it to the URL the schema is served at.
 */
export function methodOutputSchema(step: string): JsonObject | null {
  if (!STEP_NAME.test(step)) return null;
  const cached = selfContained.get(step);
  if (cached !== undefined) return cached;
  const source = FILES.get(METHOD_PROMPTS_DIR + "/" + step + ".schema.json");
  let schema: JsonObject | null = null;
  if (source !== undefined) {
    const documents: JsonObject[] = [];
    for (const [path, content] of FILES) {
      if (path.startsWith(METHOD_SCHEMAS_DIR + "/") && path.endsWith(".json")) documents.push(JSON.parse(content) as JsonObject);
    }
    const inlined = inlineSchemaReferences(JSON.parse(source) as JsonObject, documents);
    schema = Object.fromEntries(Object.entries(inlined).filter(([key]) => key !== "$id"));
  }
  selfContained.set(step, schema);
  return schema;
}

export function methodPromptUrl(baseUrl: string, step: string): string {
  return baseUrl + "/api/method/prompts/" + step + ".md";
}

export function methodSchemaUrl(baseUrl: string, step: string): string {
  return baseUrl + "/api/method/schemas/" + step + ".schema.json";
}

/** A step's self-contained output schema as served, identified by its own URL. */
export function servedOutputSchema(baseUrl: string, step: string): JsonObject | null {
  const schema = methodOutputSchema(step);
  if (!schema) return null;
  const { $schema, ...rest } = schema;
  return { ...($schema === undefined ? {} : { $schema }), $id: methodSchemaUrl(baseUrl, step), ...rest };
}

/**
 * GET /api/method: the method version the site accepts contributions under, each step's prompt and
 * self-contained output schema, and (with `files`) every file the version is computed over, so a
 * client can recompute the version and know the files are the ones it names.
 */
export function methodIndex(baseUrl: string, options: { files: boolean }): JsonObject {
  const steps: JsonObject = {};
  for (const step of methodStepNames()) {
    steps[step] = {
      prompt_path: METHOD_PROMPTS_DIR + "/" + step + ".md",
      prompt_url: methodPromptUrl(baseUrl, step),
      prompt: methodPrompt(step),
      schema_path: METHOD_PROMPTS_DIR + "/" + step + ".schema.json",
      schema_url: methodSchemaUrl(baseUrl, step),
      schema: servedOutputSchema(baseUrl, step),
    };
  }
  return {
    method_version: CURRENT_METHOD_VERSION.version,
    hash: CURRENT_METHOD_VERSION.hash,
    how_computed:
      "SHA-256 over every file in `paths` (path and content, framed as in packages/core/src/method-version.ts, computeMethodVersion); method_version is \"mv_\" plus the first 16 hex characters. `?files=1` adds each file's content so the version can be recomputed.",
    paths: CURRENT_METHOD_VERSION.includedPaths,
    steps,
    files_url: baseUrl + "/api/method?files=1",
    ...(options.files ? { files: methodFiles() } : {}),
  };
}
