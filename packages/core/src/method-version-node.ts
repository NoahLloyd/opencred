import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  computeMethodVersion,
  METHOD_PROMPTS_DIR,
  METHOD_RULE_MODULES,
  METHOD_SCHEMAS_DIR,
  type MethodFileEntry,
  type MethodVersionResult,
} from "./method-version.js";

async function listFiles(root: string, dir: string, recursive: boolean): Promise<string[]> {
  let dirents;
  try {
    dirents = await readdir(join(root, dir), { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const paths: string[] = [];
  for (const dirent of dirents) {
    if (dirent.name.startsWith(".")) continue;
    const path = `${dir}/${dirent.name}`;
    if (dirent.isFile()) paths.push(path);
    else if (recursive && dirent.isDirectory()) paths.push(...(await listFiles(root, path, true)));
  }
  return paths;
}

/**
 * Reads the candidate method files from a repository checkout. Node/Bun only; import it from
 * `@opencred/core/method-version-node`, never from the browser-safe main entry.
 */
export async function readMethodFiles(repoRoot: string): Promise<MethodFileEntry[]> {
  const candidates = [
    ...(await listFiles(repoRoot, METHOD_SCHEMAS_DIR, false)),
    ...(await listFiles(repoRoot, METHOD_PROMPTS_DIR, true)),
    ...METHOD_RULE_MODULES,
  ];
  const entries: MethodFileEntry[] = [];
  for (const path of candidates) {
    try {
      entries.push({ path, content: await readFile(join(repoRoot, path), "utf8") });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return entries;
}

/** Computes the method version of a repository checkout on disk. */
export async function computeRepoMethodVersion(repoRoot: string): Promise<MethodVersionResult> {
  return computeMethodVersion(await readMethodFiles(repoRoot));
}
