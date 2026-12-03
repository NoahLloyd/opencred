import { describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  commonSchema,
  computeMethodVersion,
  contributionSchema,
  criteriaSchema,
  isMethodFile,
  METHOD_RULE_MODULES,
  METHOD_VERSION_PATTERN,
  NON_METHOD_CORE_MODULES,
  verdictChangeSchema,
  verdictSchema,
  type MethodFileEntry,
} from "../src/index.js";
import { computeRepoMethodVersion, readMethodFiles } from "../src/method-version-node.js";

const thisDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(thisDir, "../../..");
const coreSrcDir = resolve(thisDir, "../src");

const BASE: MethodFileEntry[] = [
  { path: "packages/core/schemas/common.schema.json", content: '{\n  "title": "Common"\n}\n' },
  { path: "packages/core/schemas/verdict.schema.json", content: '{\n  "title": "Verdict"\n}\n' },
  { path: "packages/core/src/quote-check.ts", content: "export const CHECKER = 1;\n" },
  { path: "packages/core/src/scoring.ts", content: "export const PRIOR = 2;\n" },
  { path: "agent/prompts/judge.md", content: "Judge the claim as stated.\n" },
  { path: "agent/prompts/schemas/judge.output.json", content: "{}\n" },
  { path: "README.md", content: "# opencred\n" },
  { path: "docs/decisions.md", content: "# Decisions\n" },
  { path: "packages/core/tests/scoring.test.ts", content: "test\n" },
  { path: ".github/workflows/ci.yml", content: "name: CI\n" },
  { path: "web/src/app/page.tsx", content: "export default 1;\n" },
  { path: "extension/src/lib/types.ts", content: "export {};\n" },
];

const INCLUDED = [
  "agent/prompts/judge.md",
  "agent/prompts/schemas/judge.output.json",
  "packages/core/schemas/common.schema.json",
  "packages/core/schemas/verdict.schema.json",
  "packages/core/src/quote-check.ts",
  "packages/core/src/scoring.ts",
];

function edit(entries: MethodFileEntry[], path: string, content: string): MethodFileEntry[] {
  const found = entries.some((e) => e.path === path);
  const next = entries.map((e) => (e.path === path ? { path, content } : e));
  return found ? next : [...next, { path, content }];
}

async function versionOf(entries: MethodFileEntry[]): Promise<string> {
  return (await computeMethodVersion(entries)).version;
}

describe("computeMethodVersion", () => {
  it("returns a version, full hash and sorted included paths", async () => {
    const result = await computeMethodVersion(BASE);
    expect(result.version).toMatch(METHOD_VERSION_PATTERN);
    expect(result.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(result.version).toBe(`mv_${result.hash.slice(0, 16)}`);
    expect(result.includedPaths).toEqual(INCLUDED);
  });

  it("hashes the documented length-prefixed framing with SHA-256", async () => {
    const result = await computeMethodVersion(BASE);
    const byPath = new Map(BASE.map((e) => [e.path, e.content]));
    const sha = createHash("sha256").update("opencred-method-version/1\n");
    for (const path of INCLUDED) {
      const content = byPath.get(path) ?? "";
      sha.update(`path ${Buffer.byteLength(path)}\n${path}\ncontent ${Buffer.byteLength(content)}\n${content}\n`);
    }
    expect(result.hash).toBe(sha.digest("hex"));
  });

  it("is independent of entry order", async () => {
    const reference = await computeMethodVersion(BASE);
    const reversed = await computeMethodVersion([...BASE].reverse());
    const rotated = await computeMethodVersion([...BASE.slice(5), ...BASE.slice(0, 5)]);
    expect(reversed).toEqual(reference);
    expect(rotated).toEqual(reference);
  });

  it("treats CRLF, a leading BOM and Windows path separators like their POSIX equivalents", async () => {
    const windows = BASE.map((e) => ({
      path: `./${e.path.replace(/\//g, "\\")}`,
      content: `\uFEFF${e.content.replace(/\n/g, "\r\n")}`,
    }));
    expect(await computeMethodVersion(windows)).toEqual(await computeMethodVersion(BASE));
  });

  it("keeps lone carriage returns significant", async () => {
    const changed = edit(BASE, "agent/prompts/judge.md", "Judge the claim\ras stated.\n");
    expect(await versionOf(changed)).not.toBe(await versionOf(BASE));
  });

  it("changes when a schema, prompt or rule module is edited, added or removed", async () => {
    const base = await versionOf(BASE);
    const variants = [
      edit(BASE, "packages/core/schemas/verdict.schema.json", '{\n  "title": "Verdict v2"\n}\n'),
      edit(BASE, "packages/core/schemas/claim.schema.json", "{}\n"),
      edit(BASE, "agent/prompts/judge.md", "Judge the claim as stated; every qualifier counts.\n"),
      edit(BASE, "agent/prompts/extract.md", "Extract claims.\n"),
      edit(BASE, "packages/core/src/scoring.ts", "export const PRIOR = 3;\n"),
      edit(BASE, "packages/core/src/sampling.ts", "export const CAP = 60;\n"),
      BASE.filter((e) => e.path !== "packages/core/src/quote-check.ts"),
    ];
    const versions = await Promise.all(variants.map(versionOf));
    for (const version of versions) expect(version).not.toBe(base);
    expect(new Set(versions).size).toBe(versions.length);
  });

  it("does not change when files outside the allowlist are edited or added", async () => {
    const base = await versionOf(BASE);
    const variants = [
      edit(BASE, "README.md", "# opencred, now with more words\n"),
      edit(BASE, "docs/decisions.md", "# Decisions\n\nNew entry.\n"),
      edit(BASE, "docs/how-it-works.md", "How it works.\n"),
      edit(BASE, "packages/core/tests/scoring.test.ts", "more tests\n"),
      edit(BASE, "packages/core/tests/fixtures/sample.json", "{}\n"),
      edit(BASE, ".github/workflows/ci.yml", "name: CI v2\n"),
      edit(BASE, "web/src/app/page.tsx", "export default 2;\n"),
      edit(BASE, "web/src/data/subjects.json", "[]\n"),
      edit(BASE, "extension/src/lib/types.ts", "export type X = 1;\n"),
      edit(BASE, "packages/core/README.md", "# core\n"),
      edit(BASE, "agent/prompts/README.md", "# How to write prompts\n"),
      edit(BASE, "agent/prompts/.DS_Store", "junk"),
      edit(BASE, "agent/cli/index.ts", "export {};\n"),
      edit(BASE, "packages/core/src/index.ts", "export * from './x.js';\n"),
      edit(BASE, "packages/core/src/validate.ts", "export const X = 1;\n"),
      edit(BASE, "packages/core/src/method-version.ts", "export {};\n"),
      edit(BASE, "packages/core/src/generated/types.ts", "export type X = 1;\n"),
      edit(BASE, "packages/core/schemas/nested/extra.json", "{}\n"),
      edit(BASE, "packages/core/package.json", "{}\n"),
    ];
    for (const variant of variants) expect(await versionOf(variant)).toBe(base);
  });

  it("rejects duplicate paths, unnormalised paths and an empty allowlist match", async () => {
    await expect(computeMethodVersion([...BASE, { path: "agent\\prompts\\judge.md", content: "x" }])).rejects.toThrow(
      /Duplicate method file path/,
    );
    await expect(computeMethodVersion([{ path: "../agent/prompts/judge.md", content: "x" }])).rejects.toThrow(/repo-relative/);
    await expect(computeMethodVersion([{ path: "/agent/prompts/judge.md", content: "x" }])).rejects.toThrow(/repo-relative/);
    await expect(computeMethodVersion([{ path: "README.md", content: "x" }])).rejects.toThrow(/No method files/);
  });

  it("produces values accepted by every method_version field in the schemas", async () => {
    const { version } = await computeMethodVersion(BASE);
    const defs = commonSchema.$defs as Record<string, { pattern?: string; minLength?: number }>;
    const fields = [
      contributionSchema.$defs.ContributionBase.properties.method_version,
      criteriaSchema.properties.method_version,
      verdictSchema.properties.method_version,
      verdictChangeSchema.properties.method_version,
    ] as { $ref?: string; type?: string; pattern?: string; minLength?: number }[];
    for (const field of fields) {
      const resolved = field.$ref ? defs[field.$ref.split("/").pop() ?? ""] ?? {} : field;
      expect(version.length).toBeGreaterThanOrEqual(resolved.minLength ?? 0);
      if (resolved.pattern) expect(version).toMatch(new RegExp(resolved.pattern));
    }
  });
});

describe("method-version allowlist against the real repo", () => {
  it("classifies every top-level packages/core/src module as method or plumbing, never both", () => {
    const onDisk = readdirSync(coreSrcDir, { withFileTypes: true })
      .filter((d) => d.isFile() && d.name.endsWith(".ts"))
      .map((d) => `packages/core/src/${d.name}`);
    const ruleSet = new Set(METHOD_RULE_MODULES);
    for (const path of NON_METHOD_CORE_MODULES) expect(ruleSet.has(path)).toBe(false);
    const classified = new Set([...METHOD_RULE_MODULES, ...NON_METHOD_CORE_MODULES]);
    const unclassified = onDisk.filter((path) => !classified.has(path));
    expect(unclassified).toEqual([]);
    for (const path of onDisk) expect(isMethodFile(path)).toBe(ruleSet.has(path));
  });

  it("hashes the real repo's schemas and existing rule modules and nothing else", async () => {
    const result = await computeRepoMethodVersion(repoRoot);
    expect(result.version).toMatch(METHOD_VERSION_PATTERN);

    const schemaPaths = readdirSync(resolve(repoRoot, "packages/core/schemas"))
      .filter((name) => name.endsWith(".json"))
      .map((name) => `packages/core/schemas/${name}`);
    expect(schemaPaths.length).toBeGreaterThanOrEqual(9);
    for (const path of schemaPaths) expect(result.includedPaths).toContain(path);
    for (const path of result.includedPaths) {
      expect(isMethodFile(path)).toBe(true);
      expect(path.includes("\\")).toBe(false);
    }
    expect([...result.includedPaths].sort()).toEqual(result.includedPaths);
    expect(result.includedPaths.some((p) => /README|\/tests\/|^docs\/|^web\/|^extension\/|^\.github\//.test(p))).toBe(false);

    const manual = result.includedPaths.map((path) => ({ path, content: readFileSync(resolve(repoRoot, path), "utf8") }));
    expect(await computeMethodVersion(manual)).toEqual(result);
    expect(await computeMethodVersion(await readMethodFiles(repoRoot))).toEqual(result);
  });
});

describe("browser-safe main entry", () => {
  it("never reaches node: builtins or the Node method-version helper from src/index.ts", () => {
    const seen = new Set<string>();
    const queue = [resolve(coreSrcDir, "index.ts")];
    while (queue.length > 0) {
      const file = queue.pop() ?? "";
      if (seen.has(file)) continue;
      seen.add(file);
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
        const specifier = match[1] ?? "";
        expect(specifier.startsWith("node:")).toBe(false);
        expect(specifier).not.toContain("method-version-node");
        if (specifier.startsWith(".") && specifier.endsWith(".js")) {
          queue.push(resolve(dirname(file), specifier.replace(/\.js$/, ".ts")));
        }
      }
    }
    expect(seen.has(resolve(coreSrcDir, "method-version.ts"))).toBe(true);
  });
});
