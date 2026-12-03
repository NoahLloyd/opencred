import { describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { computeRepoMethodVersion } from "../src/method-version-node.js";
import { writeCurrentMethodVersion } from "../scripts/write-method-version.js";

const repoRoot = resolve(import.meta.dir, "../../..");

describe("write-method-version", () => {
  it("writes the checkout's method version as an importable module", async () => {
    const dir = mkdtempSync(join(tmpdir(), "opencred-mv-"));
    try {
      const written = await writeCurrentMethodVersion(repoRoot, dir);
      const expected = await computeRepoMethodVersion(repoRoot);
      expect(written).toEqual(expected);
      const module = (await import(pathToFileURL(join(dir, "current-method-version.js")).href)) as {
        CURRENT_METHOD_VERSION: { version: string; hash: string; includedPaths: string[] };
      };
      expect(module.CURRENT_METHOD_VERSION).toEqual({ version: expected.version, hash: expected.hash, includedPaths: expected.includedPaths });
      expect(Object.isFrozen(module.CURRENT_METHOD_VERSION)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
