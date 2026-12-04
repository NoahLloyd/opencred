import { afterAll, describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The CLI as a stranger gets it: `npm pack` (which builds it), `npm install` of the tarball into an
 * empty directory with plain npm, and the installed binary run under Node. Nothing from this
 * repository's node_modules is on the path of the installed copy, so a dependency that was not
 * bundled, a workspace reference left in the manifest or a file missing from the tarball fails here.
 * Needs `npm` and `node` (20 or newer) on PATH, as the release workflow has.
 */
const cliRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const base = mkdtempSync(join(tmpdir(), "opencred-pack-test-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));

/** The environment without what `bun test` and `bun run` add, so npm and node behave as in a plain shell. */
function plainEnv(extra: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value === undefined || /^(npm_|BUN_|OPENCRED_|NODE_ENV$|INIT_CWD$)/i.test(name)) continue;
    env[name] = value;
  }
  return { ...env, ...extra };
}

function run(command: string, args: string[], options: { cwd: string; env?: Record<string, string> }) {
  const result = spawnSync(command, args, { cwd: options.cwd, env: options.env ?? plainEnv(), encoding: "utf8", timeout: 240_000 });
  if (result.error) throw new Error(command + " " + args.join(" ") + " could not start: " + result.error.message);
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

describe("the published package", () => {
  it(
    "packs without workspace references, installs with plain npm into an empty directory, and runs under Node",
    async () => {
      const manifestBefore = readFileSync(join(cliRoot, "package.json"), "utf8");
      const packDir = join(base, "pack");
      mkdirSync(packDir);
      const cache = join(base, "npm-cache");
      const packed = run("npm", ["pack", "--pack-destination", packDir, "--cache", cache], { cwd: cliRoot });
      expect([packed.code, packed.stderr.includes("npm error") ? packed.stderr : ""]).toEqual([0, ""]);
      const tarballs = readdirSync(packDir).filter((name) => name.endsWith(".tgz"));
      expect(tarballs).toHaveLength(1);
      const tarball = join(packDir, tarballs[0]!);

      // Packing leaves the repository's own manifest exactly as it was.
      expect(readFileSync(join(cliRoot, "package.json"), "utf8")).toBe(manifestBefore);
      expect(existsSync(join(cliRoot, "package.json.repository"))).toBe(false);

      // What the tarball's manifest promises.
      const unpacked = join(base, "unpacked");
      mkdirSync(unpacked);
      expect(run("tar", ["-xzf", tarball, "-C", unpacked], { cwd: base }).code).toBe(0);
      const manifestText = readFileSync(join(unpacked, "package", "package.json"), "utf8");
      const manifest = JSON.parse(manifestText) as Record<string, any>;
      expect(manifestText).not.toContain("workspace:");
      expect(manifestText).not.toContain("@opencred/core");
      expect(manifest.dependencies ?? {}).toEqual({});
      expect(manifest.devDependencies).toBeUndefined();
      expect(manifest.scripts).toBeUndefined();
      expect(manifest.name).toBe("opencred");
      expect(manifest.bin).toEqual({ opencred: "./dist/cli.js" });
      expect(manifest.engines).toEqual({ node: ">=20" });
      expect(readFileSync(join(unpacked, "package", "dist", "cli.js"), "utf8").startsWith("#!/usr/bin/env node\n")).toBe(true);
      expect(existsSync(join(unpacked, "package", "assets", "method", "agent", "prompts", "research.md"))).toBe(true);
      expect(existsSync(join(unpacked, "package", "README.md"))).toBe(true);

      // A stranger's empty project.
      const project = join(base, "project");
      mkdirSync(project);
      writeFileSync(join(project, "package.json"), JSON.stringify({ name: "stranger", private: true }) + "\n");
      const installed = run("npm", ["install", tarball, "--no-audit", "--no-fund", "--cache", cache], { cwd: project });
      expect([installed.code, installed.code === 0 ? "" : installed.stderr]).toEqual([0, ""]);
      expect(readdirSync(join(project, "node_modules")).filter((name) => !name.startsWith(".")).sort()).toEqual(["opencred"]);
      const bin = join(project, "node_modules", ".bin", "opencred");
      expect(existsSync(bin)).toBe(true);

      const nodeVersion = run("node", ["--version"], { cwd: project }).stdout.trim();
      expect(Number(/^v(\d+)/.exec(nodeVersion)?.[1])).toBeGreaterThanOrEqual(20);

      const help = run("node", [bin, "--help"], { cwd: project });
      expect([help.code, help.stderr]).toEqual([0, ""]);
      expect(help.stdout).toContain("Usage: opencred <command> [options]");

      const version = run("node", [bin, "--version"], { cwd: project });
      expect([version.code, version.stderr]).toEqual([0, ""]);
      expect(version.stdout.trim()).toMatch(new RegExp("^opencred " + manifest.version.replaceAll(".", "\\.") + " \\(method mv_[0-9a-f]{16}\\)$"));

      // `work` against a site, here a local one: the installed binary makes real HTTP requests under
      // Node and sends no key even though one is set.
      const seen: { path: string; authorization: string | null }[] = [];
      const server = Bun.serve({
        port: 0,
        hostname: "127.0.0.1",
        fetch(request) {
          const url = new URL(request.url);
          seen.push({ path: url.pathname, authorization: request.headers.get("authorization") });
          const empty = { total: 0, items: [] };
          return Response.json({
            generated_at: "2026-12-04T00:00:00.000Z",
            people_with_coverage_gaps: { total: 1, items: [{ person_id: "s_1", slug: "jane-doe", name: "Jane Doe", documents: 2, suggested_sources: [{ rank: 1, year: 2019, forward_looking: false }] }] },
            documents_needing_extraction: empty,
            claims_needing_criteria: empty,
            criteria_needing_review: empty,
            claims_needing_research: empty,
            judging: { claims_awaiting_judges: 3, assignment: null, how: "" },
          });
        },
      });
      try {
        const env = plainEnv({ OPENCRED_KEY: "oc_" + "0".repeat(48), OPENCRED_CONFIG_DIR: join(base, "config"), NO_PROXY: "127.0.0.1", no_proxy: "127.0.0.1" });
        const work = await new Promise<{ code: number | null; stdout: string; stderr: string }>((done) => {
          // Not spawnSync: the server above answers on this process's event loop.
          const child = Bun.spawn(["node", bin, "work", "--api", "http://127.0.0.1:" + server.port], { cwd: project, env, stdout: "pipe", stderr: "pipe" });
          void Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]).then(([code, stdout, stderr]) => done({ code, stdout, stderr }));
        });
        expect([work.code, work.stderr]).toEqual([0, ""]);
        expect(work.stdout).toContain("Jane Doe (2 documents; needs 2019)");
        expect(work.stdout).toContain("3 claims await a first verdict");
        expect(seen).toEqual([{ path: "/api/work", authorization: null }]);
      } finally {
        await server.stop(true);
      }
    },
    300_000
  );
});
