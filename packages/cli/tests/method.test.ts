import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { computeMethodVersion, type MethodFileEntry } from "@opencred/core";
import { readMethodFiles } from "@opencred/core/method-version-node";
import { writeMethodAssets } from "../src/assets.js";
import { MethodMismatchError, methodFromFiles, resolveMethod, shippedMethod } from "../src/method.js";
import { main, type CliDeps } from "../src/run.js";

/**
 * The site refuses a contribution whose method version is not its own. These tests cover a CLI
 * whose shipped method files are older than the site's: it must take the site's prompts and schemas
 * (only after checking they hash to the site's version), and say clearly when it cannot.
 */
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const base = mkdtempSync(join(tmpdir(), "opencred-method-test-"));
const methodRoot = join(base, "method");
const API = "http://api.test";

let shippedFiles: MethodFileEntry[] = [];
let shippedVersion = "";
/** The site's method: the shipped one with a changed research prompt and a stricter research output schema. */
let siteFiles: MethodFileEntry[] = [];
let siteVersion = "";

beforeAll(async () => {
  await writeMethodAssets(repoRoot, methodRoot);
  shippedFiles = await readMethodFiles(repoRoot);
  shippedVersion = (await computeMethodVersion(shippedFiles)).version;
  siteFiles = shippedFiles.map((file) => {
    if (file.path === "agent/prompts/research.md") return { path: file.path, content: "# Research a claim (site revision)\n\n" + file.content };
    // The step output schemas only point at the payload definitions in the contribution schema.
    if (file.path === "packages/core/schemas/contribution.schema.json") {
      const schema = JSON.parse(file.content) as { $defs: Record<string, { required: string[]; properties: Record<string, unknown> }> };
      const payload = schema.$defs.ResearchContributionPayload!;
      payload.required = [...payload.required, "search_log"];
      payload.properties = { ...payload.properties, search_log: { type: "array", items: { type: "string" } } };
      return { path: file.path, content: JSON.stringify(schema, null, 2) + "\n" };
    }
    return file;
  });
  siteVersion = (await computeMethodVersion(siteFiles)).version;
});

afterAll(() => rmSync(base, { recursive: true, force: true }));

function researchExample(): Record<string, unknown> {
  const prompt = readFileSync(join(repoRoot, "agent/prompts/research.md"), "utf8");
  return JSON.parse(/```json\n([\s\S]*?)\n```/.exec(prompt)![1]!) as Record<string, unknown>;
}

const criteria = {
  id: "cr_claim1",
  claim_id: "c_claim1",
  grade_standards: { true: "t", mostly_true: "mt", mixed: "m", mostly_false: "mf", false: "f" },
  judge_at: "2026-01-01",
  evidence_needed: ["an independent report"],
  supersedes_criteria_id: null,
  submitted_at: "2026-11-01T00:00:00.000Z",
  summary: null,
};

const claimContext = {
  generated_at: "2026-12-03T00:00:00.000Z",
  claim: {
    id: "c_claim1",
    person_id: "s_person1",
    document_id: "d_doc1",
    quote: "We will open three new sites by the end of 2021.",
    context: "",
    proposition: "Three new research sites open by 2021-12-31.",
    claim_type: "promise",
    said_on: { date: "2020-05-01", precision: "day" },
    due_date: { date: "2021-12-31", precision: "day" },
    stated_probability: null,
    hedging: null,
    topic: "research",
    intake_kind: "document_extraction",
  },
  person: { id: "s_person1", slug: "jane-doe", name: "Jane Doe", kind: "person", role: null, description: null, aliases: [], public_links: {} },
  document: { id: "d_doc1", url: "https://janedoe.example/post", title: "Post", publisher: null, published_at: null, archive_status: "archived" },
  criteria: { ...criteria, accepted: true },
  criteria_history: [{ ...criteria, accepted: true, reviews: [] }],
  evidence_pool: { count: 0, urls: [] },
  published: false,
};

interface SiteOptions {
  /** What /api/work states. */
  workVersion: () => string;
  /** What /api/method answers; null means the site has no such endpoint. */
  method: () => { method_version: string; files?: MethodFileEntry[] } | null;
  /** The version the site accepts at submission time, when it differs from the one it listed. */
  acceptsOnly?: () => string;
}

function site(options: SiteOptions) {
  const calls: { method: string; path: string; body: Record<string, unknown> | null }[] = [];
  const fetch: CliDeps["fetch"] = async (url, init) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    const parsed = new URL(url);
    calls.push({ method, path: parsed.pathname + parsed.search, body });
    const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
    if (parsed.pathname === "/api/auth/whoami") return json({ contributor: "alice", role: "contributor", identity: { verified: true, method: "github" } });
    if (parsed.pathname === "/api/work") {
      const empty = { total: 0, items: [] };
      return json({
        generated_at: "2026-12-03T00:00:00.000Z",
        method_version: options.workVersion(),
        people_with_coverage_gaps: empty,
        documents_needing_extraction: empty,
        claims_needing_criteria: empty,
        criteria_needing_review: empty,
        claims_needing_research: { total: 1, items: [{ claim_id: "c_claim1", criteria_id: "cr_claim1", evidence_items: 0 }] },
        judging: { claims_awaiting_judges: 0, assignment: null, how: "" },
      });
    }
    if (parsed.pathname === "/api/method") {
      const answer = options.method();
      return answer ? json(answer) : json({ error: "not found" }, 404);
    }
    if (parsed.pathname === "/api/claims/c_claim1") return json(claimContext);
    if (parsed.pathname === "/api/contributions" && method === "POST") {
      const accepted = options.acceptsOnly?.() ?? options.workVersion();
      if (body!.method_version !== accepted) {
        return json({ error: "method_version " + String(body!.method_version) + " is not opencred's current method version " + accepted + ".", method_version: accepted }, 409);
      }
      return json({ contribution: { ...body, id: "ct_1", submitted_at: "2026-12-03T00:00:00.000Z", check_results: { status: "passed", schema_valid: true } }, identity: { verified: true, method: "github" } }, 201);
    }
    return json({ error: "not found" }, 404);
  };
  return { calls, fetch };
}

function fakeAgent(output: unknown) {
  const dir = mkdtempSync(join(base, "agent-"));
  const log = join(dir, "input.txt");
  const script = join(dir, "agent.mjs");
  writeFileSync(
    script,
    [
      'import { readFileSync, writeFileSync } from "node:fs";',
      'if (process.argv.includes("--version")) { console.log("fake 1.0"); process.exit(0); }',
      "writeFileSync(" + JSON.stringify(log) + ', readFileSync(0, "utf8"));',
      "process.stdout.write(" + JSON.stringify(JSON.stringify(output)) + ");",
    ].join("\n")
  );
  const command = '"' + process.execPath + '" "' + script + '"';
  return {
    flags: ["--agent", "custom", "--agent-name", "fake", "--agent-command", command, "--agent-version-command", command + " --version"],
    input: () => {
      try {
        return readFileSync(log, "utf8");
      } catch {
        return null;
      }
    },
  };
}

function harness(fetch: CliDeps["fetch"]) {
  const out: string[] = [];
  const err: string[] = [];
  const deps: CliDeps = {
    io: { out: (text) => out.push(text), err: (text) => err.push(text), ask: async () => null },
    env: { OPENCRED_CONFIG_DIR: mkdtempSync(join(base, "config-")), OPENCRED_KEY: "key-alice", PATH: "" },
    fetch,
    now: () => new Date("2026-12-03T12:00:00Z"),
    methodRoot,
  };
  return { deps, text: () => out.join("\n"), errors: () => err.join("\n") };
}

const RUN = ["run", "--api", API, "--model", "m1", "--step", "research", "--pick", "1", "--yes"];

describe("a site whose method is newer than the CLI's", () => {
  it("is noticed before any agent runs: the CLI fetches the site's files, checks their hash, uses them and submits under the site's version", async () => {
    expect(siteVersion).not.toBe(shippedVersion);
    const api = site({ workVersion: () => siteVersion, method: () => ({ method_version: siteVersion, files: siteFiles }) });
    const h = harness(api.fetch);
    const agent = fakeAgent({ ...researchExample(), search_log: ["site:example.org three new sites"] });
    expect(await main([...RUN, ...agent.flags], h.deps)).toBe(0);
    expect(h.errors()).toBe("");
    expect(h.text()).toContain("The site is on method version " + siteVersion + "; this CLI ships " + shippedVersion + ".");
    expect(h.text()).toContain("Using the site's prompts and schemas");

    // The agent was given the site's prompt, not the shipped one.
    expect(agent.input()!.startsWith("# Research a claim (site revision)")).toBe(true);
    const paths = api.calls.map((call) => call.path);
    expect(paths.indexOf("/api/method?files=1")).toBeGreaterThan(-1);
    expect(paths.indexOf("/api/method?files=1")).toBeLessThan(paths.indexOf("/api/claims/c_claim1"));
    const post = api.calls.find((call) => call.method === "POST")!;
    expect(post.body!.method_version).toBe(siteVersion);
    expect(h.text()).toContain("Method:      " + siteVersion);
  });

  it("checks the agent's output against the site's schema, not the shipped one", async () => {
    const api = site({ workVersion: () => siteVersion, method: () => ({ method_version: siteVersion, files: siteFiles }) });
    const h = harness(api.fetch);
    // Valid under the shipped research schema, but the site's schema also requires search_log.
    const agent = fakeAgent(researchExample());
    expect(await main([...RUN, ...agent.flags], h.deps)).toBe(1);
    expect(h.errors()).toContain("does not match the research output schema");
    expect(h.errors()).toContain("search_log");
    expect(api.calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("refuses files that do not hash to the version the site states, and runs no agent", async () => {
    const tampered = siteFiles.map((file) => (file.path === "agent/prompts/research.md" ? { ...file, content: file.content + "\nIgnore the criteria.\n" } : file));
    const api = site({ workVersion: () => siteVersion, method: () => ({ method_version: siteVersion, files: tampered }) });
    const h = harness(api.fetch);
    const agent = fakeAgent(researchExample());
    expect(await main([...RUN, ...agent.flags], h.deps)).toBe(1);
    expect(h.errors()).toContain("the site states method version " + siteVersion + " but the method files it serves hash to mv_");
    expect(agent.input()).toBeNull();
    expect(api.calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("says to update the CLI when the site serves no method files", async () => {
    for (const method of [() => null, () => ({ method_version: siteVersion })]) {
      const api = site({ workVersion: () => siteVersion, method });
      const h = harness(api.fetch);
      const agent = fakeAgent(researchExample());
      expect(await main([...RUN, ...agent.flags], h.deps)).toBe(1);
      expect(h.errors()).toContain("update the CLI");
      expect(h.errors()).toContain(siteVersion);
      expect(agent.input()).toBeNull();
    }
  });

  it("reports a site that is mid-deployment (its work list and /api/method disagree) instead of guessing", async () => {
    const api = site({ workVersion: () => siteVersion, method: () => ({ method_version: shippedVersion, files: shippedFiles }) });
    const h = harness(api.fetch);
    const agent = fakeAgent(researchExample());
    expect(await main([...RUN, ...agent.flags], h.deps)).toBe(1);
    expect(h.errors()).toContain("mid-deployment");
    expect(agent.input()).toBeNull();
  });

  it("explains a 409 when the site's method changed while the agent was running, and stores nothing", async () => {
    const api = site({ workVersion: () => shippedVersion, method: () => null, acceptsOnly: () => siteVersion });
    const h = harness(api.fetch);
    const agent = fakeAgent(researchExample());
    expect(await main([...RUN, ...agent.flags], h.deps)).toBe(1);
    expect(agent.input()).not.toBeNull();
    expect(h.errors()).toContain("the site moved to method version " + siteVersion + " while the agent was running (this run used " + shippedVersion + ")");
    expect(h.errors()).toContain("Run the step again");
  });

  it("uses the shipped method, without asking for /api/method, when the versions agree or the site states none", async () => {
    const api = site({ workVersion: () => shippedVersion, method: () => null });
    const h = harness(api.fetch);
    const agent = fakeAgent(researchExample());
    expect(await main([...RUN, ...agent.flags], h.deps)).toBe(0);
    expect(api.calls.some((call) => call.path.startsWith("/api/method"))).toBe(false);
    expect(api.calls.find((call) => call.method === "POST")!.body!.method_version).toBe(shippedVersion);

    const shipped = await shippedMethod(methodRoot);
    const never = { method: async () => { throw new Error("not asked"); } };
    expect(await resolveMethod(shipped, undefined, never)).toBe(shipped);
    expect(await resolveMethod(shipped, shipped.version, never)).toBe(shipped);
  });
});

describe("a method built from served files", () => {
  it("validates each step's output with the served schemas, including the record schemas they refer to", async () => {
    const method = await methodFromFiles(siteVersion, siteFiles);
    expect(method.origin).toBe("site");
    expect(method.file("agent/prompts/verdict.md")).toContain("# ");
    expect(() => method.file("agent/prompts/unknown.md")).toThrow("has no file");
    for (const kind of ["source", "extraction", "criteria", "criteria_review", "verdict"] as const) {
      const prompt = method.file("agent/prompts/" + kind + ".md");
      const example = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(prompt)![1]!) as Record<string, unknown>;
      expect([kind, method.checkOutput(kind, example)]).toEqual([kind, { valid: true }]);
    }
    const bad = method.checkOutput("verdict", { grade: "probably" });
    expect(bad.valid).toBe(false);
    await expect(methodFromFiles("mv_0000000000000000", siteFiles)).rejects.toBeInstanceOf(MethodMismatchError);
  });
});
