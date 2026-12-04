import _Ajv2020, { type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import _addFormats from "ajv-formats";
import { computeMethodVersion, validateContributionPayload, type MethodFileEntry, type ValidationErrorDetail } from "@opencred/core";
import { ApiError, type OpencredApi } from "./api.js";
import { methodAssetRoot, readMethodAssets } from "./assets.js";
import type { StepKind } from "./steps.js";
import type { MethodResponse } from "./types.js";

/** How a step's output did against the step's output schema. */
export type OutputCheck = { valid: true } | { valid: false; errors: ValidationErrorDetail[] } | { valid: null; reason: string };

/**
 * The method one run works under: the prompts the agent is given, the schema its output is checked
 * against, and the version the contribution is submitted under. The three always belong together:
 * they come from one set of files whose hash is the version.
 */
export interface Method {
  version: string;
  /** "shipped": the files this CLI was built with. "site": files fetched from the site because it has moved on. */
  origin: "shipped" | "site";
  /** A method file by its repository-relative path, such as agent/prompts/research.md. */
  file(path: string): string;
  checkOutput(kind: StepKind, payload: unknown): OutputCheck;
}

const PROMPTS_DIR = "agent/prompts";
const SCHEMAS_DIR = "packages/core/schemas";

export function stepPromptPath(kind: StepKind): string {
  return PROMPTS_DIR + "/" + kind + ".md";
}

function fileReader(files: ReadonlyMap<string, string>, origin: string): (path: string) => string {
  return (path) => {
    const content = files.get(path);
    if (content === undefined) throw new Error("the " + origin + " method has no file " + path);
    return content;
  };
}

/** The method this CLI ships: its own copy of the files, and the validator compiled from them. */
export async function shippedMethod(root: string = methodAssetRoot()): Promise<Method> {
  const entries = await readMethodAssets(root);
  const { version } = await computeMethodVersion(entries);
  const files = new Map(entries.map((entry) => [entry.path, entry.content]));
  return {
    version,
    origin: "shipped",
    file: fileReader(files, "shipped"),
    checkOutput: (kind, payload) => {
      const result = validateContributionPayload(kind, payload);
      return result.valid ? { valid: true } : { valid: false, errors: result.errors };
    },
  };
}

function unwrapDefault<T>(module: T | { default: T }): T {
  return module && typeof module === "object" && "default" in module ? module.default : module;
}

const Ajv2020 = unwrapDefault<typeof _Ajv2020.default>(_Ajv2020);
const addFormats = unwrapDefault<typeof _addFormats.default>(_addFormats);

function ajvErrors(errors: ErrorObject[] | null | undefined): ValidationErrorDetail[] {
  return (errors ?? []).map((error) => ({
    path: error.instancePath || "/",
    keyword: error.keyword,
    message: error.message ?? "schema validation failed",
    params: error.params as Record<string, unknown>,
  }));
}

/**
 * Checks output against a step's output schema taken from a set of method files rather than from
 * this build: the record schemas the output schema refers to are registered by their own `$id`.
 * Schemas newer than this CLI may use keywords it does not know; those are ignored rather than
 * treated as errors, and the site checks every submission against its own schema anyway.
 */
function schemaChecker(files: ReadonlyMap<string, string>): (kind: StepKind, payload: unknown) => OutputCheck {
  let ajv: InstanceType<typeof Ajv2020> | null = null;
  const compiled = new Map<StepKind, ValidateFunction>();
  return (kind, payload) => {
    let validate = compiled.get(kind);
    if (!validate) {
      try {
        if (!ajv) {
          ajv = new Ajv2020({ allErrors: true, strict: false });
          addFormats(ajv);
          for (const [path, content] of files) {
            if (path.startsWith(SCHEMAS_DIR + "/") && path.endsWith(".json")) ajv.addSchema(JSON.parse(content) as object);
          }
        }
        const source = files.get(PROMPTS_DIR + "/" + kind + ".schema.json");
        if (source === undefined) return { valid: null, reason: "the site's method has no output schema for " + kind };
        validate = ajv.compile(JSON.parse(source) as object);
        compiled.set(kind, validate);
      } catch (error) {
        return { valid: null, reason: "this CLI cannot read the site's " + kind + " output schema (" + (error as Error).message + ")" };
      }
    }
    return validate(payload) ? { valid: true } : { valid: false, errors: ajvErrors(validate.errors) };
  };
}

export class MethodMismatchError extends Error {}

/**
 * A method built from files a site served, used only after checking that the files hash to the
 * version the site states: otherwise a contribution could be recorded under a version whose
 * prompts are not the ones the agent was given.
 */
export async function methodFromFiles(statedVersion: string, served: readonly MethodFileEntry[]): Promise<Method> {
  let computed: string;
  try {
    computed = (await computeMethodVersion(served)).version;
  } catch (error) {
    throw new MethodMismatchError("the site's method files cannot be hashed: " + (error as Error).message);
  }
  if (computed !== statedVersion) {
    throw new MethodMismatchError("the site states method version " + statedVersion + " but the method files it serves hash to " + computed + "; not using them");
  }
  const files = new Map(served.map((entry) => [entry.path, entry.content]));
  return { version: statedVersion, origin: "site", file: fileReader(files, "site's"), checkOutput: schemaChecker(files) };
}

/**
 * Decides which method a run works under, before any agent runs. The site refuses a contribution
 * whose method version is not its own (409), so when the site has moved on from the files this CLI
 * ships, the CLI fetches the site's files from /api/method, checks they hash to the site's version,
 * and works under those. A site that states no version (an older deployment) gets the shipped method.
 */
export async function resolveMethod(shipped: Method, siteVersion: string | undefined, api: Pick<OpencredApi, "method">): Promise<Method> {
  if (siteVersion === undefined || siteVersion === shipped.version) return shipped;
  let response: MethodResponse;
  try {
    response = await api.method();
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
    throw new MethodMismatchError("the site is on method version " + siteVersion + " and this CLI ships " + shipped.version + ", and the site does not serve its method files (/api/method answered 404); update the CLI");
  }
  if (response.method_version !== siteVersion) {
    throw new MethodMismatchError("the site's work list states method version " + siteVersion + " but /api/method states " + String(response.method_version) + "; it may be mid-deployment, try again shortly");
  }
  if (!Array.isArray(response.files) || response.files.length === 0) {
    throw new MethodMismatchError("the site is on method version " + siteVersion + " and this CLI ships " + shipped.version + ", but the site did not serve its method files; update the CLI");
  }
  return methodFromFiles(siteVersion, response.files);
}
