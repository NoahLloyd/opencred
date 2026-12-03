import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { computeMethodVersion, type MethodFileEntry } from "@opencred/core";
import { readMethodFiles } from "@opencred/core/method-version-node";
import type { StepKind } from "./steps.js";

/**
 * The CLI ships the method files it runs with (the step prompts, their output schemas, the record
 * schemas and the deterministic rule modules) under `assets/method/`, at their repository-relative
 * paths. A contributor needs no checkout, and the `method_version` the CLI records is the hash of
 * exactly the files that produced the answer. `bun run build` copies them from the repository.
 */
export function methodAssetRoot(): string {
  const candidates = ["../assets/method", "../../assets/method"].map((relative) => fileURLToPath(new URL(relative, import.meta.url)));
  const found = candidates.find((dir) => existsSync(join(dir, "agent", "prompts")));
  if (!found) throw new Error("the CLI's method files are missing (looked in " + candidates.join(", ") + "); run `bun run build` in packages/cli");
  return found;
}

/** Copies every method file of a repository checkout into a CLI asset directory, replacing what was there. */
export async function writeMethodAssets(repoRoot: string, outDir: string): Promise<number> {
  const files = await readMethodFiles(repoRoot);
  await rm(outDir, { recursive: true, force: true });
  for (const file of files) {
    const target = join(outDir, file.path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, file.content, "utf8");
  }
  return files.length;
}

async function walk(dir: string, prefix: string): Promise<MethodFileEntry[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: MethodFileEntry[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const path = prefix + entry.name;
    if (entry.isDirectory()) files.push(...(await walk(join(dir, entry.name), path + "/")));
    else if (entry.isFile()) files.push({ path, content: await readFile(join(dir, entry.name), "utf8") });
  }
  return files;
}

/** The method version the shipped files define (see packages/core/src/method-version.ts). */
export async function shippedMethodVersion(root: string = methodAssetRoot()): Promise<string> {
  return (await computeMethodVersion(await walk(root, ""))).version;
}

/** A step's prompt, or a reviewer slot's when `promptPath` (repo-relative, from CRITERIA_REVIEWER_SLOTS) is given. */
export async function readStepPrompt(kind: StepKind, root: string = methodAssetRoot(), promptPath?: string): Promise<string> {
  return readFile(promptPath ? join(root, ...promptPath.split("/")) : join(root, "agent", "prompts", kind + ".md"), "utf8");
}
