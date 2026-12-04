/**
 * Builds what the published CLI ships:
 *
 * - `dist/cli.js` and `dist/index.js`: the CLI and its library entry, with everything they import
 *   from `@opencred/core` (and its schema validator) bundled in, so the installed package needs no
 *   other package. They are plain ES modules for Node 20 or newer.
 * - `assets/method/`: the repository's method files, which the CLI runs with and hashes.
 *
 * Run by `bun run build` and by `prepack`; neither directory is committed.
 */
import { chmod, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeMethodAssets } from "../src/assets.js";

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(here, "..");
const outDir = resolve(packageRoot, "dist");
const SHEBANG = "#!/usr/bin/env node\n";

await rm(outDir, { recursive: true, force: true });
const result = await Bun.build({
  entrypoints: [resolve(packageRoot, "src/cli.ts"), resolve(packageRoot, "src/index.ts")],
  outdir: outDir,
  target: "node",
  format: "esm",
  splitting: true,
  sourcemap: "none",
  minify: false,
});
if (!result.success) {
  for (const log of result.logs) process.stderr.write(String(log) + "\n");
  throw new Error("bundling the CLI failed");
}

// The bundle must stand alone: any import left pointing outside it and outside Node would fail
// in an installed copy, where neither the workspace nor its dependencies exist.
const scanner = new Bun.Transpiler({ loader: "js" });
for (const output of result.outputs) {
  for (const { path: specifier } of scanner.scanImports((await output.text()).replace(/^#![^\n]*\n/, ""))) {
    if (specifier.startsWith("node:") || specifier.startsWith("./") || specifier.startsWith("../")) continue;
    throw new Error(output.path + " still imports " + specifier + ", which an installed CLI would not have");
  }
}

const cli = resolve(outDir, "cli.js");
const source = await readFile(cli, "utf8");
if (!source.startsWith("#!")) await writeFile(cli, SHEBANG + source, "utf8");
await chmod(cli, 0o755);

const assets = resolve(packageRoot, "assets/method");
const count = await writeMethodAssets(resolve(packageRoot, "../.."), assets);
process.stdout.write("Bundled " + result.outputs.length + " files into " + outDir + " and copied " + count + " method files into " + assets + "\n");
