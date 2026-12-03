/**
 * Writes the method version of this checkout into web/src/app/run.txt/method-version.json, which
 * /run.txt tells agents without the CLI to record. Run it after changing a prompt or schema:
 *   bun packages/cli/scripts/write-method-version.ts
 */
import { writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { computeRepoMethodVersion } from "@opencred/core/method-version-node";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const { version } = await computeRepoMethodVersion(repoRoot);
const target = resolve(repoRoot, "web/src/app/run.txt/method-version.json");
await writeFile(target, JSON.stringify({ method_version: version }, null, 2) + "\n", "utf8");
process.stdout.write("Wrote " + version + " to " + target + "\n");
