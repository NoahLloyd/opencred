import { afterAll, afterEach, beforeAll, describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { computeRepoMethodVersion } from "@opencred/core/method-version-node";
import { extractJsonObject, splitCommandLine } from "../src/agents.js";
import { shippedMethodVersion, writeMethodAssets } from "../src/assets.js";
import { workMenu } from "../src/display.js";
import { resolveIdentity } from "../src/identity.js";
import { main, type CliDeps } from "../src/run.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const base = mkdtempSync(join(tmpdir(), "opencred-cli-test-"));
const methodRoot = join(base, "method");
let repoMethodVersion = "";

beforeAll(async () => {
  await writeMethodAssets(repoRoot, methodRoot);
  repoMethodVersion = (await computeRepoMethodVersion(repoRoot)).version;
});

afterAll(() => rmSync(base, { recursive: true, force: true }));

function promptExample(kind: string): Record<string, unknown> {
  const prompt = readFileSync(join(repoRoot, "agent/prompts", kind + ".md"), "utf8");
  const match = /```json\n([\s\S]*?)\n```/.exec(prompt);
  return JSON.parse(match![1]!) as Record<string, unknown>;
}

const API = "http://api.test";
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

const work = (assignment: unknown = null) => ({
  generated_at: "2026-12-03T00:00:00.000Z",
  people_with_coverage_gaps: {
    total: 1,
    items: [{ person_id: "s_person1", slug: "jane-doe", name: "Jane Doe", documents: 2, suggested_sources: [{ rank: 1, year: 2019, forward_looking: true }] }],
  },
  documents_needing_extraction: { total: 0, items: [] },
  claims_needing_criteria: { total: 0, items: [] },
  criteria_needing_review: { total: 0, items: [] },
  claims_needing_research: { total: 2, items: [{ claim_id: "c_claim1", criteria_id: "cr_claim1", evidence_items: 0 }, { claim_id: "c_claim2", criteria_id: "cr_claim2", evidence_items: 3 }] },
  judging: { claims_awaiting_judges: 4, assignment, how: "" },
});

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
  person: { id: "s_person1", slug: "jane-doe", name: "Jane Doe", kind: "person", role: null, description: null, aliases: [], public_links: { website: "https://www.janedoe.example/about" } },
  document: { id: "d_doc1", url: "https://janedoe.example/post", title: "Post", publisher: null, published_at: null, archive_status: "archived" },
  criteria: { ...criteria, accepted: true },
  criteria_history: [{ ...criteria, accepted: true, reviews: [] }],
  evidence_pool: { count: 1, urls: ["https://news.example/already"] },
  published: false,
};

const evidence = {
  claim: claimContext.claim,
  criteria: { ...criteria, accepted: true },
  publication: { status: "unpublished" },
  evidence: [
    { id: "e_one", claim_id: "c_claim1", url: "https://news.example/a", publisher: "News", published_at: null, quote: "Opened in November 2021.", note: null, note_hidden: true, independence: "independent" },
  ],
  counts: { pooled: 1, dropped_unverified: 0, notes_hidden: 1 },
};

interface Call {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

function mockApi(options: { assignment?: unknown; checkStatus?: "passed" | "failed"; errors?: string[]; criteriaNeedingReview?: unknown[] } = {}) {
  const calls: Call[] = [];
  const fetch = async (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    calls.push({ method, url, headers: init?.headers ?? {}, body });
    const parsed = new URL(url);
    const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
    const key = /^Bearer (.+)$/.exec(init?.headers?.Authorization ?? "")?.[1];
    if (parsed.pathname === "/api/auth/whoami") {
      if (key === "secret-key") return json({ contributor: "etak-labs", role: "auditor", identity: { verified: true, method: "auditor_key" } });
      if (key?.startsWith("key-")) return json({ contributor: key.slice(4), role: "contributor", identity: { verified: true, method: "github" } });
      return json({ error: "That key is not valid" }, 401);
    }
    if (parsed.pathname === "/api/work") {
      const open = work(key ? (options.assignment ?? null) : null);
      const reviews = options.criteriaNeedingReview ?? [];
      return json({ ...open, criteria_needing_review: { total: reviews.length, items: reviews } });
    }
    if (parsed.pathname === "/api/claims/c_claim1") return json(claimContext);
    if (parsed.pathname === "/api/claims/c_claim1/evidence") return json(evidence);
    if (parsed.pathname === "/api/contributions" && method === "POST") {
      const payload = body!.payload as { evidence?: unknown[] };
      const n = payload.evidence?.length ?? 0;
      return json(
        {
          contribution: {
            ...body,
            id: "ct_20261203T000000000Z_abcd",
            submitted_at: "2026-12-03T00:00:00.000Z",
            check_results: {
              status: options.checkStatus ?? "passed",
              schema_valid: true,
              quote_checks: Array.from({ length: n }, (_, i) => ({ verified: i === 0, checker_version: "q1", fuzzy_similarity: i === 0 ? 1 : 0.82 })),
              figure_checks: Array.from({ length: n }, (_, i) => ({ passed: i !== 0, checker_version: "f1", unquoted_figures: i === 0 ? ["40%"] : [], note_hidden: i === 0 })),
              ...(n > 0 ? { criteria_before_evidence: true } : {}),
              ...(options.errors ? { errors: options.errors } : {}),
            },
          },
          identity: { verified: true, method: "github" },
          records: { persons: [], documents: [], claims: [], evidence: n > 0 ? ["e_x_0"] : [] },
        },
        201
      );
    }
    return json({ error: "not found" }, 404);
  };
  return { calls, fetch };
}

let dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

/** A fake agent CLI: prints its version, logs its arguments and stdin, and answers with fixed output. */
function fakeAgent(output: string, exitCode = 0) {
  const dir = mkdtempSync(join(base, "agent-"));
  dirs.push(dir);
  const log = join(dir, "log.json");
  const script = join(dir, "fake-agent.mjs");
  writeFileSync(
    script,
    [
      'import { readFileSync, writeFileSync } from "node:fs";',
      "const args = process.argv.slice(2);",
      'if (args.includes("--version")) { console.log("fake-agent 1.2.3"); process.exit(0); }',
      'const input = readFileSync(0, "utf8");',
      "writeFileSync(" + JSON.stringify(log) + ", JSON.stringify({ args, input }));",
      "process.stdout.write(" + JSON.stringify(output) + ");",
      "process.exit(" + exitCode + ");",
    ].join("\n")
  );
  const command = '"' + process.execPath + '" "' + script + '"';
  return {
    flags: ["--agent", "custom", "--agent-name", "fake-agent", "--agent-command", command + " --model {{model}}", "--agent-version-command", command + " --version"],
    ran: () => {
      try {
        return JSON.parse(readFileSync(log, "utf8")) as { args: string[]; input: string };
      } catch {
        return null;
      }
    },
  };
}

function harness(answers: (string | null)[] = [], fetch?: CliDeps["fetch"], env: Record<string, string> = {}) {
  const configDir = mkdtempSync(join(base, "config-"));
  dirs.push(configDir);
  const out: string[] = [];
  const err: string[] = [];
  const asked: string[] = [];
  const deps: CliDeps = {
    io: {
      out: (text) => out.push(text),
      err: (text) => err.push(text),
      ask: async (question) => {
        asked.push(question);
        return answers.length > 0 ? answers.shift()! : null;
      },
    },
    env: { OPENCRED_CONFIG_DIR: configDir, PATH: "", ...env },
    fetch,
    now: () => new Date("2026-12-03T12:00:00Z"),
    methodRoot,
  };
  return { deps, out, err, asked, configDir, text: () => out.join("\n"), errors: () => err.join("\n") };
}

async function signIn(h: ReturnType<typeof harness>, handle = "alice", key = "key-" + handle) {
  h.deps.fetch ??= mockApi().fetch;
  expect(await main(["signin", "--api", API, "--key", key], h.deps)).toBe(0);
}

describe("opencred run: picking work", () => {
  it("lists open work without asking for a judging assignment, runs the agent on the picked item and submits", async () => {
    const api = mockApi();
    const h = harness(["2", "y"], api.fetch);
    await signIn(h);
    const agent = fakeAgent("Here is my answer:\n```json\n" + JSON.stringify(promptExample("research")) + "\n```\n");
    const code = await main(["run", "--api", API, "--model", "claude-opus-4-6", ...agent.flags], h.deps);
    expect(h.errors()).toBe("");
    expect(code).toBe(0);

    const workCalls = api.calls.filter((c) => c.url.includes("/api/work"));
    expect(workCalls).toHaveLength(1);
    expect(new URL(workCalls[0]!.url).searchParams.has("contributor")).toBe(false);
    expect(h.text()).toContain("Research a claim (2 open)");
    expect(h.text()).toContain("j. Take a random judging assignment");

    const ran = agent.ran()!;
    expect(ran.args).toEqual(["--model", "claude-opus-4-6"]);
    expect(ran.input.startsWith("# Research a claim")).toBe(true);
    const task = JSON.parse(ran.input.slice(ran.input.lastIndexOf("\n\n{") + 2)) as Record<string, any>;
    expect(task.claim.id).toBe("c_claim1");
    expect(task.claim.source_url).toBe("https://janedoe.example/post");
    expect(task.criteria.id).toBe("cr_claim1");
    expect(task.pooled_urls).toEqual(["https://news.example/already"]);
    expect(task.person_domains).toEqual(["janedoe.example"]);
    expect(task.today).toBe("2026-12-03");

    const post = api.calls.find((c) => c.method === "POST")!;
    expect(post.url).toBe(API + "/api/contributions");
    const body = post.body as Record<string, any>;
    expect(body.kind).toBe("research");
    expect(body.contributor).toBe("alice");
    expect(body.model).toBe("claude-opus-4-6");
    expect(body.harness).toEqual({ name: "fake-agent", version: "fake-agent 1.2.3" });
    expect(body.method_version).toBe(repoMethodVersion);
    expect(body.payload.claim_id).toBe("c_claim1");
    expect(body.payload.criteria_id).toBe("cr_claim1");
    expect(post.headers.Authorization).toBe("Bearer key-alice");
  });

  it("shows the check results: quotes dropped, notes hidden, accepted", async () => {
    const api = mockApi();
    const h = harness([], api.fetch);
    await signIn(h);
    const example = promptExample("research") as { evidence: Record<string, unknown>[] };
    const output = { ...example, evidence: [example.evidence[0], { ...example.evidence[0], url: "https://other.example/b" }] };
    const agent = fakeAgent(JSON.stringify(output));
    const code = await main(["run", "--api", API, "--model", "gpt-5.4", "--step", "research", "--pick", "1", "--yes", ...agent.flags], h.deps);
    expect(code).toBe(0);
    const text = h.text();
    expect(text).toContain("Harness:     fake-agent fake-agent 1.2.3");
    expect(text).toContain("Contributor: alice, verified GitHub account");
    expect(text).toContain("Quotes:      1 of 2 verified word for word; 1 dropped");
    expect(text).toContain("#2 not found on opencred's copy of the page (closest match 82% similar)");
    expect(text).toContain("Notes:       1 hidden from judges");
    expect(text).toContain("#1 states 40%, not in its quote");
    expect(text).toContain("Result:      accepted (checks passed)");
  });

  it("reports a contribution the API rejected, with its reasons", async () => {
    const api = mockApi({ checkStatus: "failed", errors: ["criteria review: alice wrote criteria cr_claim1 and cannot review them"] });
    const h = harness([], api.fetch);
    await signIn(h);
    const agent = fakeAgent(JSON.stringify(promptExample("research")));
    const code = await main(["run", "--api", API, "--model", "m1", "--step", "research", "--yes", ...agent.flags], h.deps);
    expect(code).toBe(2);
    expect(h.text()).toContain("Problem:     criteria review: alice wrote criteria cr_claim1 and cannot review them");
    expect(h.text()).toContain("Result:      rejected");
  });

  it("lets a contributor choose to judge only a claim they worked on", async () => {
    const api = mockApi();
    const h = harness([], api.fetch);
    await signIn(h);
    const agent = fakeAgent("{}");
    const code = await main(["run", "--api", API, "--model", "m1", "--step", "verdict", ...agent.flags], h.deps);
    expect(code).toBe(1);
    expect(h.errors()).toContain("only a claim you extracted, wrote criteria for or researched");
    expect(agent.ran()).toBeNull();

    const own = { ...work(), judging: { claims_awaiting_judges: 1, assignment: null, own_claims: [{ claim_id: "c_claim1", criteria_id: "cr_claim1", verdicts: 0, model_families: [], published: false }], how: "" } };
    const menu = workMenu(own, 5);
    expect(menu.lines).toContain("  4. c_claim1 (you worked on this claim; 0 verdicts so far)");
    expect(menu.entries.find((entry) => entry.key === "4")!.target).toEqual({ step: "verdict", claim_id: "c_claim1", criteria_id: "cr_claim1" });
  });
});

describe("opencred run: random judging", () => {
  const assignment = { id: "as_1", contributor: "alice", claim_id: "c_claim1", criteria_id: "cr_claim1", assigned_at: "2026-12-03T00:00:00.000Z", identity: { verified: true, method: "github" } };

  it("takes the assignment the API draws and judges only that claim on the pooled evidence", async () => {
    const api = mockApi({ assignment });
    const h = harness([], api.fetch);
    await signIn(h);
    const verdict = { ...promptExample("verdict"), claim_id: "c_other", evidence_used: ["e_one"] };
    const agent = fakeAgent(JSON.stringify(verdict));
    const code = await main(["run", "--api", API, "--judge", "--model", "gemini-3-pro", "--yes", ...agent.flags], h.deps);
    expect(h.errors()).toBe("");
    expect(code).toBe(0);
    const workCall = api.calls.find((c) => c.url.includes("/api/work"))!;
    expect(workCall.headers.Authorization).toBe("Bearer key-alice");
    expect(h.text()).toContain("Assigned at random: claim c_claim1 under criteria cr_claim1.");
    const task = JSON.parse(agent.ran()!.input.slice(agent.ran()!.input.lastIndexOf("\n\n{") + 2)) as Record<string, any>;
    expect(task.evidence[0].id).toBe("e_one");
    expect(task.evidence[0].note).toBeNull();
    expect(task.evidence[0].note_hidden).toBe(true);
    expect(h.text()).toContain('replaced claim_id "c_other" with "c_claim1" from the task');
    const body = api.calls.find((c) => c.method === "POST")!.body as Record<string, any>;
    expect(body.kind).toBe("verdict");
    expect(body.payload.claim_id).toBe("c_claim1");
    expect(body.model).toBe("gemini-3-pro");
  });

  it("also takes the random assignment when the contributor answers j in the menu", async () => {
    const api = mockApi({ assignment });
    const h = harness(["j", "n"], api.fetch);
    await signIn(h);
    const agent = fakeAgent(JSON.stringify(promptExample("verdict")));
    expect(await main(["run", "--api", API, "--model", "m1", ...agent.flags], h.deps)).toBe(0);
    expect(h.text()).toContain("Assigned at random: claim c_claim1");
    expect(h.text()).toContain("Not submitted.");
    expect(api.calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("says so when no claim is waiting for this judge, without running the agent", async () => {
    const api = mockApi({ assignment: null });
    const h = harness([], api.fetch);
    await signIn(h);
    const agent = fakeAgent("{}");
    expect(await main(["run", "--api", API, "--judge", "--model", "m1", ...agent.flags], h.deps)).toBe(0);
    expect(h.text()).toContain("No claim is waiting for a judge you may take");
    expect(agent.ran()).toBeNull();
  });
});

describe("opencred run: local checks before submitting", () => {
  it("rejects output that does not match the step's output schema and submits nothing", async () => {
    const api = mockApi({ assignment: { id: "as_1", contributor: "alice", claim_id: "c_claim1", criteria_id: "cr_claim1", assigned_at: "x", identity: { verified: true, method: "github" } } });
    const h = harness([], api.fetch);
    await signIn(h);
    const agent = fakeAgent(JSON.stringify({ ...promptExample("verdict"), grade: "probably" }));
    const code = await main(["run", "--api", API, "--judge", "--model", "m1", "--yes", ...agent.flags], h.deps);
    expect(code).toBe(1);
    expect(h.errors()).toContain("does not match the verdict output schema");
    expect(h.errors()).toContain("/grade");
    expect(api.calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("rejects a reply with no JSON object", async () => {
    const api = mockApi();
    const h = harness([], api.fetch);
    await signIn(h);
    const agent = fakeAgent("I could not find anything.");
    expect(await main(["run", "--api", API, "--model", "m1", "--step", "research", "--yes", ...agent.flags], h.deps)).toBe(1);
    expect(h.errors()).toContain("contained no JSON object");
    expect(api.calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("requires the model to be stated and never guesses it", async () => {
    const api = mockApi();
    const h = harness([null], api.fetch);
    await signIn(h);
    const agent = fakeAgent(JSON.stringify(promptExample("research")));
    expect(await main(["run", "--api", API, "--step", "research", "--yes", ...agent.flags], h.deps)).toBe(1);
    expect(h.errors()).toContain("state the model with --model");
    expect(agent.ran()).toBeNull();
  });

  it("requires the agent to report its version", async () => {
    const api = mockApi();
    const h = harness([], api.fetch);
    await signIn(h);
    const flags = ["--agent", "custom", "--agent-command", '"' + process.execPath + '" -e "1"', "--agent-version-command", '"' + process.execPath + '" -e "process.exit(3)"'];
    expect(await main(["run", "--api", API, "--model", "m1", "--step", "research", "--yes", ...flags], h.deps)).toBe(1);
    expect(h.errors()).toContain("could not read the agent's version");
  });

  it("dry-run checks the output and submits nothing", async () => {
    const api = mockApi();
    const h = harness([], api.fetch);
    await signIn(h);
    const agent = fakeAgent(JSON.stringify(promptExample("research")));
    expect(await main(["run", "--api", API, "--model", "m1", "--step", "research", "--dry-run", ...agent.flags], h.deps)).toBe(0);
    expect(h.text()).toContain("Dry run");
    expect(api.calls.some((c) => c.method === "POST")).toBe(false);
  });
});

describe("identity", () => {
  it("refuses to run before a key is stored, and says where to sign in", async () => {
    const h = harness([], mockApi().fetch);
    expect(await main(["run", "--api", API, "--model", "m1"], h.deps)).toBe(1);
    expect(h.errors()).toContain("not signed in");
    expect(h.errors()).toContain(API + "/api/auth/github");
  });

  it("stores the key owner-readable only, under the account the API reports", async () => {
    const h = harness([], mockApi().fetch, { OPENCRED_API_URL: API });
    await signIn(h, "bob-smith");
    const path = join(h.configDir, "config.json");
    expect(JSON.parse(readFileSync(path, "utf8"))).toMatchObject({ key: "key-bob-smith", handle: "bob-smith", method: "github" });
    if (process.platform !== "win32") expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(h.text()).toContain("Signed in as bob-smith (verified GitHub account)");
    expect(await main(["whoami"], h.deps)).toBe(0);
    expect(h.out.at(-1)).toBe("bob-smith (verified GitHub account)");
    expect(await main(["signout"], h.deps)).toBe(0);
    expect(JSON.parse(readFileSync(path, "utf8")).key).toBeUndefined();
  });

  it("asks for the key after pointing at the sign-in page, and rejects a key the API does not know", async () => {
    const h = harness(["key-carol"], mockApi().fetch);
    expect(await main(["signin", "--api", API], h.deps)).toBe(0);
    expect(h.text()).toContain(API + "/api/auth/github");
    expect(h.text()).toContain("Signed in as carol");
    const bad = harness([], mockApi().fetch);
    expect(await main(["signin", "--api", API, "--key", "nope"], bad.deps)).toBe(1);
    expect(bad.errors()).toContain("not valid");
  });

  it("uses OPENCRED_KEY over the stored key and asks the API whose it is", async () => {
    const api = mockApi();
    const h = harness([], api.fetch, { OPENCRED_KEY: "key-dana" });
    const agent = fakeAgent(JSON.stringify(promptExample("research")));
    expect(await main(["run", "--api", API, "--model", "m1", "--step", "research", "--yes", ...agent.flags], h.deps)).toBe(0);
    const post = api.calls.find((c) => c.method === "POST")!;
    expect(post.headers.Authorization).toBe("Bearer key-dana");
    expect((post.body as Record<string, unknown>).contributor).toBe("dana");
  });

  it("runs a reviewer slot's published rubric prompt, only on criteria still waiting for that slot", async () => {
    const item = (claim: string, awaiting: string[]) => ({ claim_id: claim, criteria_id: "cr_claim1", submitted_at: "2026-12-01T00:00:00Z", reviews: { accept: 0, revise: 0, reject: 0 }, awaiting_reviewers: awaiting });
    const api = mockApi({ criteriaNeedingReview: [item("c_done", []), item("c_claim1", ["etak-labs"])] });
    const h = harness([], api.fetch);
    await signIn(h, "etak-labs", "secret-key");
    const agent = fakeAgent(JSON.stringify({ claim_id: "c_claim1", criteria_id: "cr_claim1", decision: "accept", notes: "No rubric failure." }));
    expect(await main(["run", "--api", API, "--model", "claude-haiku-5-5", "--step", "criteria_review", "--pick", "1", "--yes", ...agent.flags], h.deps)).toBe(0);
    expect(agent.ran()!.input).toContain("# Automated rubric review of resolution criteria");
    expect(h.text()).toContain("Etak Labs automated rubric review");
    const post = api.calls.find((c) => c.method === "POST")!;
    expect(post.body).toMatchObject({ kind: "criteria_review", model: "claude-haiku-5-5", payload: { claim_id: "c_claim1", decision: "accept" } });
    expect(await main(["run", "--api", API, "--model", "m", "--step", "criteria_review", "--pick", "2", "--yes", ...agent.flags], h.deps)).toBe(1);

    const contributor = harness([], api.fetch);
    await signIn(contributor);
    const peer = fakeAgent(JSON.stringify(promptExample("criteria_review")));
    expect(await main(["run", "--api", API, "--model", "m", "--step", "criteria_review", "--pick", "2", "--dry-run", ...peer.flags], contributor.deps)).toBe(0);
    expect(peer.ran()!.input).toContain("# Review resolution criteria for a claim");
  });

  it("sends an auditor key as a bearer token", async () => {
    const api = mockApi();
    const h = harness([], api.fetch);
    await signIn(h, "etak-labs", "secret-key");
    const agent = fakeAgent(JSON.stringify(promptExample("research")));
    expect(await main(["run", "--api", API, "--model", "m1", "--step", "research", "--yes", ...agent.flags], h.deps)).toBe(0);
    expect(api.calls.find((c) => c.method === "POST")!.headers.Authorization).toBe("Bearer secret-key");
    expect(resolveIdentity({ storedKey: "k", storedHandle: "etak-labs", storedMethod: "auditor_key" }, API)).toMatchObject({ method: "auditor_key", handle: "etak-labs" });
  });

  it("takes the API URL from OPENCRED_API_URL when no flag is given", async () => {
    const api = mockApi();
    const h = harness([], api.fetch, { OPENCRED_API_URL: "http://local.test:3000/" });
    expect(await main(["work"], h.deps)).toBe(0);
    expect(api.calls[0]!.url.startsWith("http://local.test:3000/api/work?")).toBe(true);
  });
});

describe("helpers", () => {
  it("finds the JSON object in an agent's reply", () => {
    expect(extractJsonObject('{"a":1}')).toEqual({ a: 1 });
    expect(extractJsonObject("Sure.\n```json\n{\"a\":2}\n```\nDone.")).toEqual({ a: 2 });
    expect(extractJsonObject('Answer: {"a":3} end')).toEqual({ a: 3 });
    expect(extractJsonObject("[1,2]")).toBeNull();
    expect(extractJsonObject("nothing")).toBeNull();
  });

  it("splits command lines without a shell", () => {
    expect(splitCommandLine('node "/a b/c.mjs" --model {{model}}')).toEqual(["node", "/a b/c.mjs", "--model", "{{model}}"]);
  });

  it("ships method files whose version matches the repository", async () => {
    expect(await shippedMethodVersion(methodRoot)).toBe(repoMethodVersion);
  });
});
