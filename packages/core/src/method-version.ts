/** A file offered to the method-version hash: a repo-relative path and its text content. */
export interface MethodFileEntry {
  path: string;
  content: string;
}

export interface MethodVersionResult {
  /** Short version string stored as `method_version` on contributions, criteria, verdicts and verdict changes. */
  version: string;
  /** Full lowercase SHA-256 hex digest of the framed method files. */
  hash: string;
  /** Repo-relative POSIX paths that were hashed, in hashing order. */
  includedPaths: string[];
}

export const METHOD_VERSION_PREFIX = "mv_";
export const METHOD_VERSION_HASH_CHARS = 16;
export const METHOD_VERSION_PATTERN = /^mv_[0-9a-f]{16}$/;

const FRAMING_HEADER = "opencred-method-version/1\n";

export const METHOD_SCHEMAS_DIR = "packages/core/schemas";
export const METHOD_PROMPTS_DIR = "agent/prompts";

/**
 * Deterministic rule modules in `packages/core/src/` whose behaviour defines the method.
 * Listed explicitly so that unrelated source files never change the method version;
 * modules that do not exist yet are simply absent from the hash until they land.
 */
export const METHOD_RULE_MODULES: readonly string[] = [
  "packages/core/src/contribution-checks.ts",
  "packages/core/src/coverage.ts",
  "packages/core/src/publication.ts",
  "packages/core/src/quote-check.ts",
  "packages/core/src/sampling.ts",
  "packages/core/src/scoring.ts",
  "packages/core/src/claim-eligibility.ts",
  "packages/core/src/extraction-comparison.ts",
  "packages/core/src/score-ranges.ts",
] as const;

/**
 * Top-level `packages/core/src/` modules that are plumbing, not method. Every top-level
 * module must appear in exactly one of this list or `METHOD_RULE_MODULES` (enforced in tests).
 */
export const NON_METHOD_CORE_MODULES: readonly string[] = [
  "packages/core/src/index.ts",
  "packages/core/src/measurement.ts",
  "packages/core/src/method-version.ts",
  "packages/core/src/method-version-node.ts",
  "packages/core/src/schemas.ts",
  "packages/core/src/validate.ts",
  "packages/core/src/spot-checks.ts",
] as const;

const RULE_MODULE_SET: ReadonlySet<string> = new Set(METHOD_RULE_MODULES);

/** Converts a path to repo-relative POSIX form (forward slashes, no leading `./`). */
export function normaliseMethodPath(path: string): string {
  const posix = path.replace(/\\/g, "/").replace(/^(\.\/)+/, "");
  const segments = posix.split("/");
  if (posix.startsWith("/") || /^[A-Za-z]:/.test(posix) || segments.some((s) => s === "" || s === "." || s === "..")) {
    throw new Error(`Method file path must be repo-relative and normalised: ${JSON.stringify(path)}`);
  }
  return posix;
}

/** Normalises text so Windows and Linux checkouts hash identically: drops a leading BOM and converts CRLF to LF. */
export function normaliseMethodContent(content: string): string {
  return content.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
}

/** Returns true if a repo-relative POSIX path is on the method-version allowlist. */
export function isMethodFile(path: string): boolean {
  if (RULE_MODULE_SET.has(path)) return true;
  if (path.startsWith(`${METHOD_SCHEMAS_DIR}/`)) {
    const name = path.slice(METHOD_SCHEMAS_DIR.length + 1);
    return !name.includes("/") && !name.startsWith(".") && name.endsWith(".json");
  }
  if (path.startsWith(`${METHOD_PROMPTS_DIR}/`)) {
    const segments = path.slice(METHOD_PROMPTS_DIR.length + 1).split("/");
    const name = segments[segments.length - 1] ?? "";
    return !segments.some((s) => s.startsWith(".")) && !/^readme(\.|$)/i.test(name);
  }
  return false;
}

/**
 * Computes the method version from in-memory files. Entries off the allowlist are ignored,
 * so callers may pass a whole tree. Pure and browser-safe: uses only Web Crypto.
 */
export async function computeMethodVersion(entries: readonly MethodFileEntry[]): Promise<MethodVersionResult> {
  const files = new Map<string, string>();
  for (const entry of entries) {
    const path = normaliseMethodPath(entry.path);
    if (!isMethodFile(path)) continue;
    if (files.has(path)) throw new Error(`Duplicate method file path: ${path}`);
    files.set(path, normaliseMethodContent(entry.content));
  }
  if (files.size === 0) throw new Error("No method files matched the method-version allowlist");

  const includedPaths = [...files.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [encoder.encode(FRAMING_HEADER)];
  for (const path of includedPaths) {
    const pathBytes = encoder.encode(path);
    const contentBytes = encoder.encode(files.get(path) ?? "");
    chunks.push(encoder.encode(`path ${pathBytes.length}\n`), pathBytes, encoder.encode(`\ncontent ${contentBytes.length}\n`), contentBytes, encoder.encode("\n"));
  }
  const framed = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    framed.set(chunk, offset);
    offset += chunk.length;
  }

  const digest = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", framed));
  const hash = Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
  return { version: `${METHOD_VERSION_PREFIX}${hash.slice(0, METHOD_VERSION_HASH_CHARS)}`, hash, includedPaths };
}
