import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Claim, Contribution, Criteria, Person, Verdict } from "@opencred/core";
import { GET as getActivityRoute, OPTIONS as optionsActivityRoute } from "../src/app/api/activity/route";
import { GET as getActivityStreamRoute, OPTIONS as optionsActivityStreamRoute } from "../src/app/api/activity/stream/route";
import { activityLimit, activitySummary, DEFAULT_ACTIVITY_LIMIT, MAX_ACTIVITY_LIMIT, seedOnlyState, type ActivitySummary } from "../src/lib/activity";
import type { ContributorIdentity } from "../src/lib/contributions/auth";
import { IMPORTED_CONTRIBUTOR, type SeedRecords } from "../src/lib/contributions/seed";
import { loadState, type StoredContribution } from "../src/lib/contributions/state";
import { FileSystemRecordStore } from "../src/lib/contributions/store";
import { getSlimSubjects } from "../src/lib/subjects";

const AT = new Date("2026-12-04T12:00:00.000Z");
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** The time `ms` before AT, as a contribution's submitted_at. */
function ago(ms: number): string {
  return new Date(AT.getTime() - ms).toISOString();
}

const ETAK_ORIGIN = { source: "etak" as const, source_id: "x", source_url: "https://etaklabs.com/v1/reports/rep_x/html", imported_at: null };
const ADA: Person = { id: "s_ada", slug: "ada-example", name: "Ada Example", kind: "person", public_links: {}, origin: ETAK_ORIGIN };
const GRACE: Person = { id: "s_grace", slug: "grace-example", name: "Grace Example", kind: "person", public_links: {} };
const STANDARDS = { true: "Shipped.", mostly_true: "Mostly shipped.", mixed: "Partly shipped.", mostly_false: "Mostly not shipped.", false: "Not shipped." };

function claim(id: string, personId: string, documentId: string, imported: boolean): Claim {
  return {
    id,
    person_id: personId,
    document_id: documentId,
    quote: "We will ship the " + id + " model in 2025",
    context: "",
    quote_check: { verified: !imported, checker_version: imported ? "not_checked" : "1", fuzzy_similarity: null },
    said_on: { date: "2024-03-01", precision: "day" },
    claim_type: "promise",
    proposition: "The " + id + " model would ship in 2025.",
    due_date: { date: "2025", precision: "year" },
    stated_probability: null,
    hedging: null,
    topic: "shipments",
    intake_kind: "document_extraction",
    ...(imported ? { origin: ETAK_ORIGIN } : {}),
  };
}

function importedCriteria(name: string): Criteria {
  return {
    id: "cr_" + name,
    claim_id: "c_" + name,
    grade_standards: STANDARDS,
    judge_at: "2026-11-05",
    evidence_needed: ["Company filing"],
    submitted_at: "2026-11-05T22:00:00.000Z",
    reviews: [],
    origin: ETAK_ORIGIN,
  };
}

function importedVerdict(name: string, grade: Verdict["grade"]): Verdict {
  return { id: "v_" + name, claim_id: "c_" + name, criteria_id: "cr_" + name, grade, on_time: null, rationale: "E1 reports it.", evidence_used: [], evidence_basis: "none", origin: ETAK_ORIGIN };
}

/**
 * One imported person and document with four claims: one judged true, one judged unresolvable, one
 * Etak Labs could not judge yet (not on any panel) and one without criteria.
 */
const SEED: SeedRecords = {
  persons: [ADA],
  documents: [],
  claims: ["judged", "unres", "notdue", "open"].map((name) => claim("c_" + name, "s_ada", "d_letter", true)),
  criteria: ["judged", "unres", "notdue"].map(importedCriteria),
  verdicts: [importedVerdict("judged", "true"), importedVerdict("unres", "unresolvable"), importedVerdict("notdue", "not_yet_due")],
};

const GITHUB_ID = 424242;
/** Each contributor is its own GitHub account: ids count up from GITHUB_ID in order of first use. */
const githubIds = new Map<string, number>();
function signedIn(contributor: string): ContributorIdentity {
  if (!githubIds.has(contributor)) githubIds.set(contributor, GITHUB_ID + githubIds.size);
  return { verified: true, method: "github", github_id: githubIds.get(contributor)!, tier: "github_verified" };
}

type Work = { [K in Contribution["kind"]]: { kind: K; payload: Extract<Contribution, { kind: K }>["payload"] } }[Contribution["kind"]];

/** A stored contribution as the API writes it, with the fields the activity summary reads set by the test. */
function stored(
  id: string,
  contributor: string,
  submittedAt: string,
  work: Work,
  extra: { model?: string; status?: "passed" | "failed"; role?: "auditor" } = {},
): StoredContribution {
  const contribution = {
    id,
    contributor,
    model: extra.model ?? "claude-opus-5-5",
    harness: { name: "claude-code", version: "2.1.0" },
    method_version: "mv_0123456789abcdef",
    submitted_at: submittedAt,
    check_results: { status: extra.status ?? "passed" },
    contributor_role: extra.role ?? "contributor",
    ...work,
  } as Contribution;
  return { contribution, identity: extra.role === "auditor" ? { verified: true, method: "auditor_key" } : signedIn(contributor), quote_targets: [] };
}

const source = (personId: string, person?: Person): Work => ({
  kind: "source",
  payload: { person_id: personId, ...(person ? { person } : {}), sources: [{ url: "https://news.example/talk", sample_quote: "We will ship it" }] },
});

const extraction = (personId: string, documentId: string, quotes: string[]): Work => ({
  kind: "extraction",
  payload: {
    person_id: personId,
    document_id: documentId,
    intake_kind: "document_extraction",
    claims: quotes.map((quote) => ({
      quote,
      said_on: null,
      claim_type: "promise" as const,
      proposition: "It would ship.",
      due_date: null,
      stated_probability: null,
      hedging: null,
      topic: "shipments",
    })),
  },
});

const criteria = (claimId: string): Work => ({ kind: "criteria", payload: { claim_id: claimId, grade_standards: STANDARDS, judge_at: "2026-01-31", evidence_needed: ["Company filing"] } });

const review = (claimId: string, criteriaId: string): Work => ({ kind: "criteria_review", payload: { claim_id: claimId, criteria_id: criteriaId, decision: "accept", notes: "Clear bands." } });

const research = (claimId: string, criteriaId: string, quotes: string[]): Work => ({
  kind: "research",
  payload: {
    claim_id: claimId,
    criteria_id: criteriaId,
    evidence: quotes.map((quote) => ({ url: "https://stats.example/report", publisher: "Stats Example", published_at: null, quote, note: "Shipments.", independence: "official_record" as const })),
  },
});

const verdict = (claimId: string, criteriaId: string, grade: Verdict["grade"]): Work => ({
  kind: "verdict",
  payload: { claim_id: claimId, criteria_id: criteriaId, grade, on_time: null, rationale: "The filing reports it.", evidence_used: [], evidence_basis: "official_record" },
});

let dir: string;
let store: FileSystemRecordStore;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "opencred-activity-"));
  store = new FileSystemRecordStore(dir);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

async function save(...contributions: StoredContribution[]): Promise<void> {
  for (const record of contributions) await store.create("contributions/" + record.contribution.id + ".json", JSON.stringify(record));
}

async function summary(seed: SeedRecords = SEED, at: Date = AT, limit?: number): Promise<ActivitySummary> {
  return activitySummary(await loadState(store, seed), seed, at, { limit });
}

const NO_STEPS = { source: 0, extraction: 0, criteria: 0, criteria_review: 0, research: 0, verdict: 0 };

/** Etak Labs' row over SEED while no contribution touches it: one document extracted, three criteria, two verdicts on published claims. */
const ETAK_ROW = {
  rank: 1,
  contributor: IMPORTED_CONTRIBUTOR,
  imported: true,
  total: 6,
  steps: { ...NO_STEPS, extraction: 1, criteria: 3, verdict: 2 },
  claims_extracted: 4,
  model_families: [],
  last_contribution_at: null,
};

describe("activity summary with an empty store", () => {
  it("counts Etak Labs' imported work alone", async () => {
    expect(await summary()).toEqual({
      generated_at: AT.toISOString(),
      contributors: { active: { last_hour: 0, last_24_hours: 0, last_7_days: 0, last_30_days: 0 }, all_time: { total: 1, imported: 1, contributed: 0 } },
      totals: {
        // The not_yet_due verdict is not on a panel and the claim without criteria has none.
        published_claims: { total: 2, imported: 2, contributed: 0 },
        resolved_claims: { total: 1, imported: 1, contributed: 0 },
        verdicts: { total: 2, imported: 2, contributed: 0 },
        evidence_items: { total: 0, imported: 0, contributed: 0 },
        people_covered: { total: 1, imported: 1, contributed: 0 },
      },
      leaderboard: { ranked_by: expect.stringContaining("Total accepted contributions"), contributors: 1, rows: [ETAK_ROW] },
      recent: [],
      recent_verdicts: [],
    });
  });

  it("lists nobody when nothing was imported either", async () => {
    const empty: SeedRecords = { persons: [], documents: [], claims: [], criteria: [], verdicts: [] };
    const result = await summary(empty);
    expect(result.contributors.all_time).toEqual({ total: 0, imported: 0, contributed: 0 });
    expect(result.totals.published_claims.total).toBe(0);
    expect(result.leaderboard).toMatchObject({ contributors: 0, rows: [] });
  });

  it("reads the import as loadState does with an empty store", async () => {
    expect(seedOnlyState(SEED)).toEqual(await loadState(store, SEED));
  });
});

/**
 * Alice adds Grace Example, extracts one claim of hers, reviews its criteria and judges it, then
 * judges an imported claim; Bob writes the criteria and researches the claim.
 */
async function saveTwoAccounts(): Promise<void> {
  await store.create("persons/s_grace.json", JSON.stringify(GRACE));
  await store.create("claims/c_02_0.json", JSON.stringify(claim("c_02_0", "s_grace", "d_talk", false)));
  await store.create("evidence/e_05_0.json", JSON.stringify({ id: "e_05_0", claim_id: "c_02_0" }));
  await save(
    stored("ct_01", "alice", ago(40 * DAY), source("s_grace", GRACE)),
    // Two quotes submitted, one verified: one claim record.
    stored("ct_02", "alice", ago(20 * DAY), extraction("s_grace", "d_talk", ["We will ship the c_02_0 model in 2025", "We will ship it twice"])),
    stored("ct_03", "bob", ago(10 * DAY), criteria("c_02_0")),
    stored("ct_04", "alice", ago(9 * DAY), review("c_02_0", "cr_03")),
    // Two evidence items submitted, one verified: one evidence record.
    stored("ct_05", "bob", ago(8 * DAY), research("c_02_0", "cr_03", ["The company shipped it in 2025", "The company shipped it twice"])),
    stored("ct_06", "alice", ago(2 * DAY + HOUR), verdict("c_02_0", "cr_03", "true")),
    stored("ct_07", "alice", ago(2 * DAY), verdict("c_judged", "cr_judged", "mostly_true"), { model: "gpt-5.4" }),
  );
}

describe("activity summary with contributions", () => {
  it("counts active contributors, totals and a leaderboard from two accounts", async () => {
    await saveTwoAccounts();
    const result = await summary();
    expect(result.contributors).toEqual({
      active: { last_hour: 0, last_24_hours: 0, last_7_days: 1, last_30_days: 2 },
      all_time: { total: 3, imported: 1, contributed: 2 },
    });
    // An hour after Alice's last verdict she is the one account active in the last 24 hours, and Bob's research is under 7 days old.
    expect((await summary(SEED, new Date(AT.getTime() - 2 * DAY + HOUR))).contributors.active).toEqual({ last_hour: 0, last_24_hours: 1, last_7_days: 2, last_30_days: 2 });
    // Thirty minutes after Alice's last verdict she is also active in the last hour.
    expect((await summary(SEED, new Date(AT.getTime() - 2 * DAY + 30 * 60 * 1000))).contributors.active).toEqual({ last_hour: 1, last_24_hours: 1, last_7_days: 2, last_30_days: 2 });

    expect(result.totals).toEqual({
      published_claims: { total: 3, imported: 2, contributed: 1 },
      // Etak Labs' true and Alice's mostly_true publish the imported claim as mostly_true; the other imported claim is unresolvable.
      resolved_claims: { total: 2, imported: 1, contributed: 1 },
      verdicts: { total: 4, imported: 2, contributed: 2 },
      evidence_items: { total: 1, imported: 0, contributed: 1 },
      people_covered: { total: 2, imported: 1, contributed: 1 },
    });

    expect(result.leaderboard.contributors).toBe(3);
    expect(result.leaderboard.rows).toEqual([
      ETAK_ROW,
      {
        rank: 2,
        contributor: "alice",
        imported: false,
        total: 5,
        steps: { ...NO_STEPS, source: 1, extraction: 1, criteria_review: 1, verdict: 2 },
        claims_extracted: 1,
        model_families: ["anthropic", "openai"],
        last_contribution_at: ago(2 * DAY),
      },
      {
        rank: 3,
        contributor: "bob",
        imported: false,
        total: 2,
        steps: { ...NO_STEPS, criteria: 1, research: 1 },
        claims_extracted: 0,
        model_families: ["anthropic"],
        last_contribution_at: ago(8 * DAY),
      },
    ]);
  });

  it("lists the latest contributions as events, newest first, naming only public handles", async () => {
    await saveTwoAccounts();
    const result = await summary();
    const ada = { id: "s_ada", slug: "ada-example", name: "Ada Example" };
    const grace = { id: "s_grace", slug: "grace-example", name: "Grace Example" };
    const event = { model_family: "anthropic", harness: "claude-code" };
    expect(result.recent).toEqual([
      // Etak Labs' true and Alice's mostly_true publish the imported claim as mostly_true.
      { id: "ct_07", step: "verdict", contributor: "alice", at: ago(2 * DAY), person: ada, claim_id: "c_judged", grade: "mostly_true", published_grade: "mostly_true", model_family: "openai", harness: "claude-code" },
      { id: "ct_06", step: "verdict", contributor: "alice", at: ago(2 * DAY + HOUR), person: grace, claim_id: "c_02_0", grade: "true", published_grade: "true", ...event },
      { id: "ct_05", step: "research", contributor: "bob", at: ago(8 * DAY), person: grace, claim_id: "c_02_0", ...event },
      { id: "ct_04", step: "criteria_review", contributor: "alice", at: ago(9 * DAY), person: grace, claim_id: "c_02_0", ...event },
      { id: "ct_03", step: "criteria", contributor: "bob", at: ago(10 * DAY), person: grace, claim_id: "c_02_0", ...event },
      { id: "ct_02", step: "extraction", contributor: "alice", at: ago(20 * DAY), person: grace, claim_id: null, ...event },
      { id: "ct_01", step: "source", contributor: "alice", at: ago(40 * DAY), person: grace, claim_id: null, ...event },
    ]);
    expect(result.recent_verdicts).toEqual(result.recent.slice(0, 2));
    const one = await summary(SEED, AT, 1);
    expect([one.recent.map((item) => item.id), one.recent_verdicts.map((item) => item.id)]).toEqual([["ct_07"], ["ct_07"]]);
    const text = JSON.stringify(result);
    for (const secret of [...[...githubIds.values()].map(String), "gh_", "github", "identity", "quote_targets", "key"]) expect(text).not.toContain(secret);
  });

  it("counts an account that changed its login as one contributor, under its latest name", async () => {
    signedIn("alice");
    githubIds.set("alice-renamed", githubIds.get("alice")!);
    await save(stored("ct_01", "alice", ago(2 * DAY), source("s_ada")), stored("ct_02", "alice-renamed", ago(HOUR), source("s_ada")));
    const result = await summary();
    expect(result.contributors.all_time.contributed).toBe(1);
    expect(result.contributors.active.last_7_days).toBe(1);
    expect(result.leaderboard.rows.map((row) => row.contributor)).toEqual(["etak-labs", "alice-renamed"]);
    expect(result.leaderboard.rows[1]).toMatchObject({ total: 2 });
    expect(result.recent.map((event) => event.contributor)).toEqual(["alice-renamed", "alice-renamed"]);
  });

  it("does not name a judge until the claim's panel publishes", async () => {
    // Bob's verdict of not_yet_due leaves the claim unpublished: Etak Labs' own not_yet_due is not on the panel.
    await save(stored("ct_01", "bob", ago(10 * DAY), source("s_ada")), stored("ct_02", "bob", ago(HOUR), verdict("c_notdue", "cr_notdue", "not_yet_due")));
    const waiting = await summary();
    expect(waiting.totals).toEqual(activitySummary(seedOnlyState(SEED), SEED, AT).totals);
    expect(waiting.leaderboard.rows[1]).toMatchObject({ contributor: "bob", total: 1, steps: { ...NO_STEPS, source: 1 }, last_contribution_at: ago(10 * DAY) });
    expect(waiting.recent.map((event) => event.id)).toEqual(["ct_01"]);
    expect(waiting.recent_verdicts).toEqual([]);
    // The verdict still counts where nobody is named.
    expect(waiting.contributors.active.last_24_hours).toBe(1);

    // A judge whose only work is on an unpublished panel is on no row at all.
    await save(stored("ct_03", "carol", ago(30 * 60 * 1000), verdict("c_notdue", "cr_notdue", "not_yet_due"), { model: "gpt-5.4" }));
    const hidden = await summary();
    expect(JSON.stringify([hidden.leaderboard, hidden.recent, hidden.recent_verdicts])).not.toContain("carol");
    expect(hidden.leaderboard.contributors).toBe(2);
    expect(hidden.contributors).toEqual({ active: { last_hour: 1, last_24_hours: 2, last_7_days: 2, last_30_days: 2 }, all_time: { total: 3, imported: 1, contributed: 2 } });

    // Alice's verdict publishes the claim, and every judge on its panel is then named.
    await save(stored("ct_04", "alice", ago(10 * 60 * 1000), verdict("c_notdue", "cr_notdue", "true")));
    const published = await summary();
    expect(published.recent.map((event) => event.id)).toEqual(["ct_04", "ct_03", "ct_02", "ct_01"]);
    // Each judge's own grade, beside the grade the panel publishes: not_yet_due verdicts are set aside.
    expect(published.recent_verdicts.map((event) => [event.id, event.grade, event.published_grade])).toEqual([
      ["ct_04", "true", "true"],
      ["ct_03", "not_yet_due", "true"],
      ["ct_02", "not_yet_due", "true"],
    ]);
    expect(published.leaderboard.rows.map((row) => [row.contributor, row.steps.verdict])).toEqual([
      [IMPORTED_CONTRIBUTOR, 2],
      ["bob", 1],
      ["alice", 1],
      ["carol", 1],
    ]);
    expect(published.totals.published_claims).toEqual({ total: 3, imported: 3, contributed: 0 });
    expect(published.totals.verdicts).toEqual({ total: 5, imported: 2, contributed: 3 });
  });

  it("leaves out auditor re-runs and contributions whose checks failed", async () => {
    await store.create("claims/c_01_0.json", JSON.stringify(claim("c_01_0", "s_ada", "d_letter", false)));
    await save(
      stored("ct_01", IMPORTED_CONTRIBUTOR, ago(3 * HOUR), extraction("s_ada", "d_letter", ["We will ship the c_01_0 model in 2025"]), { role: "auditor" }),
      stored("ct_02", IMPORTED_CONTRIBUTOR, ago(2 * HOUR), verdict("c_judged", "cr_judged", "false"), { role: "auditor" }),
      stored("ct_03", IMPORTED_CONTRIBUTOR, ago(2 * HOUR), review("c_judged", "cr_judged"), { role: "auditor" }),
      stored("ct_04", "mallory", ago(HOUR), verdict("c_judged", "cr_judged", "false"), { status: "failed" }),
      stored("ct_05", "mallory", ago(HOUR), source("s_ada"), { status: "failed" }),
    );
    expect(await summary()).toEqual(activitySummary(seedOnlyState(SEED), SEED, AT));
  });

  it("returns at most `limit` leaderboard rows and events", async () => {
    const handles = Array.from({ length: 12 }, (_, index) => "agent-" + String(index).padStart(2, "0"));
    // agent-00 contributes twice, everyone else once.
    await save(
      ...handles.map((handle, index) => stored("ct_" + String(index).padStart(2, "0"), handle, ago((20 - index) * HOUR), source("s_ada"))),
      stored("ct_99", "agent-00", ago(HOUR), source("s_ada")),
    );
    const three = await summary(SEED, AT, 3);
    expect(three.leaderboard.contributors).toBe(13);
    // Most contributions first; equal totals in order of handle.
    expect(three.leaderboard.rows.map((row) => [row.rank, row.contributor, row.total])).toEqual([
      [1, IMPORTED_CONTRIBUTOR, 6],
      [2, "agent-00", 2],
      [3, "agent-01", 1],
    ]);
    expect(three.recent.map((event) => event.id)).toEqual(["ct_99", "ct_11", "ct_10"]);
    expect(three.recent_verdicts).toEqual([]);
    expect(three.contributors.all_time.total).toBe(13);

    expect((await summary()).leaderboard.rows).toHaveLength(DEFAULT_ACTIVITY_LIMIT);
    expect((await summary()).recent).toHaveLength(DEFAULT_ACTIVITY_LIMIT);
    expect((await summary(SEED, AT, 500)).leaderboard.rows).toHaveLength(13);
  });

  it("reads the limit from a query value, falling back to the default and capping it", () => {
    expect([null, undefined, "", "abc", "0", "-3", "2.5"].map(activityLimit)).toEqual(Array(7).fill(DEFAULT_ACTIVITY_LIMIT));
    expect(activityLimit("7")).toBe(7);
    expect(activityLimit(String(MAX_ACTIVITY_LIMIT + 1))).toBe(MAX_ACTIVITY_LIMIT);
    expect(activityLimit("100000")).toBe(MAX_ACTIVITY_LIMIT);
  });
});

describe("GET /api/activity", () => {
  let dataDir: string;
  let before: string | undefined;

  beforeAll(() => {
    dataDir = mkdtempSync(join(tmpdir(), "opencred-activity-route-"));
    before = process.env.OPENCRED_DATA_DIR;
    process.env.OPENCRED_DATA_DIR = dataDir;
  });

  afterAll(() => {
    if (before === undefined) delete process.env.OPENCRED_DATA_DIR;
    else process.env.OPENCRED_DATA_DIR = before;
    rmSync(dataDir, { recursive: true, force: true });
  });

  it("serves the Etak import's counts from an empty store, with the public API's headers", async () => {
    const response = await getActivityRoute(new Request("http://localhost/api/activity"));
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("cache-control")).toBe("public, max-age=30");
    const body = (await response.json()) as ActivitySummary;
    expect(Number.isNaN(Date.parse(body.generated_at))).toBe(false);
    expect(body.contributors.all_time).toEqual({ total: 1, imported: 1, contributed: 0 });
    expect(body.recent).toEqual([]);
    expect(body.leaderboard.rows).toHaveLength(1);
    expect(body.leaderboard.rows[0]).toMatchObject({ rank: 1, contributor: IMPORTED_CONTRIBUTOR, imported: true });
    expect(body.leaderboard.rows[0]!.steps.verdict).toBe(body.totals.verdicts.imported);

    // The same people and resolved claims as the site's static import lists.
    const subjects = getSlimSubjects();
    expect(body.totals.people_covered).toEqual({ total: subjects.length, imported: subjects.length, contributed: 0 });
    expect(body.totals.resolved_claims.total).toBe(subjects.reduce((sum, subject) => sum + subject.n_resolved, 0));
    expect(body.totals.published_claims.total).toBeGreaterThan(body.totals.resolved_claims.total);
  });

  it("answers a preflight request and takes a limit", async () => {
    const preflight = await optionsActivityRoute();
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-methods")).toBe("GET, OPTIONS");
    const response = await getActivityRoute(new Request("http://localhost/api/activity?limit=1"));
    expect(((await response.json()) as ActivitySummary).leaderboard.rows).toHaveLength(1);
    const liveResponse = await getActivityRoute(new Request("http://localhost/api/activity?limit=1&live=1"));
    expect(liveResponse.headers.get("cache-control")).toBe("no-store");
  });

  it("streams initial activity over SSE and pushes updates immediately when a contribution is written", async () => {
    const preflight = await optionsActivityStreamRoute();
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-methods")).toBe("GET, OPTIONS");

    const controller = new AbortController();
    const response = await getActivityStreamRoute(
      new Request("http://localhost/api/activity/stream?limit=5", { signal: controller.signal }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-cache, no-transform");

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    async function nextActivityEvent(): Promise<ActivitySummary> {
      for (;;) {
        const boundary = buffer.indexOf("\n\n");
        if (boundary !== -1) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const dataLine = block.split("\n").find((line) => line.startsWith("data: "));
          if (block.includes("event: activity") && dataLine) {
            return JSON.parse(dataLine.slice("data: ".length)) as ActivitySummary;
          }
          continue;
        }
        const chunk = await reader.read();
        if (chunk.done) throw new Error("SSE stream closed before expected event");
        buffer += decoder.decode(chunk.value, { stream: true });
      }
    }

    try {
      const initial = await nextActivityEvent();
      expect(initial.recent).toEqual([]);
      expect(initial.contributors.active.last_hour).toBe(0);

      // Write a real contribution to the active store; the stream should push immediately.
      const store = new FileSystemRecordStore(dataDir);
      const firstPerson = getSlimSubjects()[0]!;
      const nowIso = new Date().toISOString();
      const entry = stored("ct_stream_live_1", "livebot", nowIso, source(firstPerson.id));
      await store.create("contributions/ct_stream_live_1.json", JSON.stringify(entry));

      const pushed = await nextActivityEvent();
      expect(pushed.contributors.active.last_hour).toBe(1);
      expect(pushed.recent[0]).toMatchObject({
        id: "ct_stream_live_1",
        contributor: "livebot",
      });
    } finally {
      controller.abort();
      await reader.cancel();
    }
  });
});
