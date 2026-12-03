/**
 * Copies the repository's method files into `assets/method/`, which the published CLI ships.
 * Run by `bun run build`; the directory is not committed.
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeMethodAssets } from "../src/assets.js";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, "../assets/method");
const count = await writeMethodAssets(resolve(here, "../../.."), outDir);
process.stdout.write("Copied " + count + " method files into " + outDir + "\n");
