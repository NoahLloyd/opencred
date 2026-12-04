/**
 * The manifest the published package carries must not name a workspace package: `workspace:*`
 * means nothing outside this repository, and everything the CLI needs is bundled into `dist/`.
 *
 *   bun scripts/publish-manifest.ts strip     run by `prepack`: writes the manifest to publish,
 *                                             keeping the repository's own beside it
 *   bun scripts/publish-manifest.ts restore   run by `postpack`: puts the repository's manifest back
 *
 * `strip` after an interrupted pack (the kept copy is still there) starts again from the kept copy.
 */
import { existsSync } from "node:fs";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = resolve(packageRoot, "package.json");
const keptPath = resolve(packageRoot, "package.json.repository");

/** The manifest as published: no development dependencies, no scripts that need the repository. */
export function publishManifest(manifest: Record<string, unknown>): Record<string, unknown> {
  const { devDependencies: _devDependencies, scripts: _scripts, ...published } = manifest;
  const text = JSON.stringify(published);
  if (text.includes("workspace:")) throw new Error("the manifest to publish still names a workspace package");
  const dependencies = published.dependencies as Record<string, string> | undefined;
  if (dependencies && Object.keys(dependencies).length > 0) {
    throw new Error("the CLI bundles what it needs; a runtime dependency (" + Object.keys(dependencies).join(", ") + ") must be a decision, not an accident");
  }
  return published;
}

async function strip(): Promise<void> {
  if (existsSync(keptPath)) await rename(keptPath, manifestPath);
  const original = await readFile(manifestPath, "utf8");
  const published = publishManifest(JSON.parse(original) as Record<string, unknown>);
  await writeFile(keptPath, original, "utf8");
  await writeFile(manifestPath, JSON.stringify(published, null, 2) + "\n", "utf8");
}

async function restore(): Promise<void> {
  if (!existsSync(keptPath)) return;
  await rm(manifestPath, { force: true });
  await rename(keptPath, manifestPath);
}

if (import.meta.main) {
  const command = process.argv[2];
  if (command === "strip") await strip();
  else if (command === "restore") await restore();
  else {
    process.stderr.write("usage: bun scripts/publish-manifest.ts strip|restore\n");
    process.exit(64);
  }
}
