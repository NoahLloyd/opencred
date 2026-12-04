/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Claim, Criteria, Document, Person, Verdict } from "@opencred/core";
import { HostRateLimiter, PageArchiver, PageFetcher, sha256Text, type TransportRequest, type TransportResponse, type VerifierClock } from "@opencred/verifier";
import { RecordStoreArchiveStore } from "../src/lib/contributions/archive-store";
import { accountKeyOf, issueAgentKey } from "../src/lib/contributions/auth";
import { handleClaimEvidenceGet, handleContributionsGet, handleContributionsPost, handleWorkGet } from "../src/lib/contributions/handlers";
import { loadSpotCheckTasks, runSpotChecks } from "../src/lib/contributions/oversight";
import type { SeedRecords } from "../src/lib/contributions/seed";
import type { ApiContext } from "../src/lib/contributions/service";
import { accountOf, judgeKey, loadState, type StoredContribution } from "../src/lib/contributions/state";
import { FileSystemRecordStore } from "../src/lib/contributions/store";
import { NOT_YET_COUNTED_NOTE, NOT_YET_COUNTED_SINGLE_NOTE, resolveLiveSubjectParam } from "../src/lib/live-subjects";
import { getAllSubjects } from "../src/lib/subjects";

/**
 * The rules on who counts as one contributor, who may judge what and when, and what a person's page
 * and scores take from a claim's panel. Each rule has its ordinary case and a hostile one: an account
 * trying to count twice, to choose the claim it judges, or to judge with nothing to judge.
 */

const KEYNOTE = "https://news.example/keynote";
const REPORT = "https://stats.example/report";
const PAGES: Record<string, string> = {
  [KEYNOTE]: "<html><body><p>Thank you all for coming. We will ship two million units in 2025, and we will open 14 new markets.</p></body></html>",
  [REPORT]: "<html><body><p>The company shipped 2.1 million units in 2025, according to its annual filing.</p></body></html>",
};
const PROMISE = "We will ship two million units in 2025";
const MARKETS = "we will open 14 new markets";
const SHIPPED = "The company shipped 2.1 million units in 2025";
const STANDARDS = { true: "Two million or more.", mostly_true: "1.8 to 2 million.", mixed: "1.5 to 1.8 million.", mostly_false: "1 to 1.5 million.", false: "Fewer than 1 million." };
const META = { model: "claude-opus-5-5", harness: { name: "claude-code", version: "2.1.0" }, method_version: "mv_0123456789abcdef" };
const AUDITOR = { authorization: "Bearer auditor-secret" };

const ADA: Person = { id: "s_ada", slug: "ada-example", name: "Ada Example", kind: "person", public_links: { x_handle: "AdaEx" }, aliases: ["Lovelace"] };
const PENDING_KEYNOTE: Document = {
  id: "d_keynote",
  url: KEYNOTE,
  title: "Keynote",
  published_at: { date: "2024-03-01", precision: "day" },
  text_sha256: null,
  archive_url: null,
  archive_status: "pending",
  added_by: "etak",
  person_ids: ["s_ada"],
  extraction_complete: false,
};
const SEED: SeedRecords = { persons: [ADA], documents: [PENDING_KEYNOTE], claims: [], criteria: [], verdicts: [] };

const ETAK_ORIGIN = { source: "etak" as const, source_id: null, source_url: null, imported_at: null };
const IMPORTED_CLAIM: Claim = {
  id: "c_judged",
  person_id: "s_ada",
  document_id: "d_letter",
  quote: "We will ship the judged model in 2025",
  context: "",
  quote_check: { verified: false, checker_version: "not_checked", fuzzy_similarity: null },
  said_on: { date: "2024-03-01", precision: "day" },
  claim_type: "promise",
  proposition: "Ada Example's company would ship the judged model in 2025.",
  due_date: { date: "2025", precision: "year" },
  stated_probability: null,
  hedging: null,
  topic: "shipments",
  intake_kind: "document_extraction",
  origin: ETAK_ORIGIN,
};
const IMPORTED_CRITERIA: Criteria = {
  id: "cr_judged",
  claim_id: "c_judged",
  grade_standards: STANDARDS,
  judge_at: "2026-11-05",
  evidence_needed: ["Company filing"],
  submitted_at: "2026-11-05T22:00:00.000Z",
  reviews: [],
  summary: "True when the judged model shipped in 2025.",
  origin: ETAK_ORIGIN,
};
const IMPORTED_VERDICT: Verdict = { id: "v_judged", claim_id: "c_judged", criteria_id: "cr_judged", grade: "true", on_time: null, rationale: "E1 reports the shipment.", evidence_used: [], evidence_basis: "none", origin: ETAK_ORIGIN };
const LETTER: Document = { ...PENDING_KEYNOTE, id: "d_letter", url: "https://news.example/letter", title: "Letter", added_by: "Etak Labs", origin: ETAK_ORIGIN };
/** Ada with one imported claim that Etak Labs judged, and the keynote nobody has extracted. */
const IMPORTED: SeedRecords = { persons: [ADA], documents: [LETTER, PENDING_KEYNOTE], claims: [IMPORTED_CLAIM], criteria: [IMPORTED_CRITERIA], verdicts: [IMPORTED_VERDICT] };

/** A clock that moves one second on every reading, so every submission gets a later timestamp. It reads 3 December 2026. */
class SteppingClock implements VerifierClock {
  private time = Date.parse("2026-12-03T12:00:00.000Z");
  now(): Date {
    this.time += 1000;
    return new Date(this.time);
  }
  async sleep(): Promise<void> {}
}

let dir: string;
/** The current agent key of each login, and the GitHub account id behind it. */
let keys: Map<string, string>;
let githubIds: Map<string, number>;
let issued: number;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "opencred-rules-"));
  keys = new Map();
  githubIds = new Map();
  issued = 0;
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function makeContext(seed: SeedRecords = SEED, overrides: Partial<ApiContext> = {}): ApiContext {
  const store = new FileSystemRecordStore(dir);
  const archiveStore = new RecordStoreArchiveStore(store);
  const clock = new SteppingClock();
  const transport = async (request: TransportRequest): Promise<TransportResponse> => {
    const page = PAGES[request.url.href];
    if (page === undefined) return { status: 404, headers: {}, body: new Uint8Array() };
    return { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, body: new TextEncoder().encode(page) };
  };
  const fetcher = new PageFetcher({ transport, resolveHost: async () => ["93.184.216.34"], rateLimiter: new HostRateLimiter({ intervalMs: 0, clock }) });
  let counter = 0;
  return {
    store,
    archiveStore,
    archiver: new PageArchiver({ fetcher, store: archiveStore, snapshots: null, clock }),
    seed: async () => seed,
    methodVersion: META.method_version,
    auditorKeys: new Map([["etak-labs", "auditor-secret"]]),
    github: null,
    clock,
    randomHex: (bytes) => (counter++).toString(16).padStart(bytes * 2, "0"),
    randomIndex: () => 0,
    waitUntil: () => {},
    ...overrides,
  };
}

/** Signs a GitHub account in under a login and returns its agent key. The same githubId under a new login is a renamed account. */
async function signIn(context: ApiContext, login: string, githubId: number): Promise<string> {
  const result = await issueAgentKey(
    context.store,
    { github_id: githubId, login },
    { now: new Date("2026-12-01T00:00:00Z"), randomHex: (bytes) => (++issued).toString(16).padStart(bytes * 2, "a"), auditorKeys: context.auditorKeys },
  );
  if (!result.ok) throw new Error(result.error);
  keys.set(login, result.key);
  githubIds.set(login, githubId);
  return result.key;
}

/** The agent key of the account with this login, signing a new account in on first use. */
async function keyOf(context: ApiContext, login: string): Promise<string> {
  return keys.get(login) ?? signIn(context, login, 5000 + githubIds.size);
}

/** The account behind `from` changes its GitHub login to `to`: the same account id signs in under the new name. */
async function rename(context: ApiContext, from: string, to: string): Promise<void> {
  await keyOf(context, from);
  await signIn(context, to, githubIds.get(from)!);
}

/** Submits as the signed-in account named by body.contributor, unless the test sends its own Authorization header. */
async function submit(context: ApiContext, body: Record<string, unknown>, headers: Record<string, string> = {}) {
  if (!("authorization" in headers) && typeof body.contributor === "string") headers = { ...headers, authorization: "Bearer " + (await keyOf(context, body.contributor)) };
  const request = new Request("http://localhost/api/contributions", { method: "POST", headers, body: JSON.stringify({ ...META, ...body }) });
  const response = await handleContributionsPost(request, context);
  return { status: response.status, body: (await response.json()) as any };
}

/** GET /api/work; with a login, as that account, which also draws its judging assignment. */
async function work(context: ApiContext, login?: string) {
  const headers: Record<string, string> = login ? { authorization: "Bearer " + (await keyOf(context, login)) } : {};
  return (await (await handleWorkGet(new Request("http://localhost/api/work", { headers }), context)).json()) as any;
}

async function evidenceOf(context: ApiContext, claimId: string) {
  return (await (await handleClaimEvidenceGet(context, claimId)).json()) as any;
}

/** Ada's page data, or null while none of her claims has published (the fixture has no static page for her). */
async function adaOrNull(context: ApiContext) {
  return (await resolveLiveSubjectParam("ada-example", { store: context.store, seed: context.seed, now: () => context.clock.now() }))?.subject ?? null;
}

async function ada(context: ApiContext) {
  return (await adaOrNull(context))!;
}

const errorsOf = (result: { body: any }): string => (result.body.contribution.check_results.errors ?? []).join(" ");
const statusOf = (result: { body: any }): string => result.body.contribution.check_results.status;

/** A full extraction of the keynote with the given quotes; returns the result, whose body.records.claims are the claims it produced. */
function extract(context: ApiContext, contributor: string, quotes: string[], intakeKind: "document_extraction" | "single_submission" = "document_extraction") {
  return submit(context, {
    contributor,
    kind: "extraction",
    payload: {
      person_id: "s_ada",
      document_id: "d_keynote",
      intake_kind: intakeKind,
      claims: quotes.map((quote) => ({
        quote,
        said_on: { date: "2024-03-01", precision: "day" },
        claim_type: "promise",
        proposition: "Ada Example's company would do this: " + quote + ".",
        due_date: { date: "2025", precision: "year" },
        stated_probability: null,
        hedging: null,
        topic: "shipments",
      })),
    },
  });
}

async function writeCriteria(context: ApiContext, contributor: string, claimId: string, judgeAt = "2026-01-31", supersedes?: string): Promise<string> {
  const result = await submit(context, {
    contributor,
    kind: "criteria",
    payload: { claim_id: claimId, grade_standards: STANDARDS, judge_at: judgeAt, evidence_needed: ["Company filing"], ...(supersedes ? { supersedes_criteria_id: supersedes } : {}) },
  });
  expect(statusOf(result)).toBe("passed");
  return "cr_" + result.body.contribution.id.slice(3);
}

function review(context: ApiContext, contributor: string, claimId: string, criteriaId: string, decision = "accept") {
  return submit(context, { contributor, kind: "criteria_review", payload: { claim_id: claimId, criteria_id: criteriaId, decision, notes: "Clear bands." } });
}

/** Criteria written by dave and accepted by erin. */
async function acceptedCriteria(context: ApiContext, claimId: string, judgeAt = "2026-01-31", supersedes?: string): Promise<string> {
  const criteriaId = await writeCriteria(context, "dave", claimId, judgeAt, supersedes);
  expect(statusOf(await review(context, "erin", claimId, criteriaId))).toBe("passed");
  return criteriaId;
}

function research(context: ApiContext, contributor: string, claimId: string, criteriaId: string, quote = SHIPPED) {
  return submit(context, {
    contributor,
    kind: "research",
    payload: { claim_id: claimId, criteria_id: criteriaId, evidence: [{ url: REPORT, publisher: "Stats Example", published_at: null, quote, note: "Shipments.", independence: "official_record" }] },
  });
}

function verdict(context: ApiContext, contributor: string, claimId: string, criteriaId: string, grade: string, evidenceUsed: string[], model = META.model, headers: Record<string, string> = {}) {
  return submit(
    context,
    {
      contributor,
      model,
      kind: "verdict",
      payload: { claim_id: claimId, criteria_id: criteriaId, grade, on_time: null, rationale: "Reasons of " + contributor + " for " + grade + ".", evidence_used: evidenceUsed, evidence_basis: "official_record" },
    },
    headers,
  );
}

/** Takes the account's random assignment and judges the assigned claim, which must be the expected one. */
async function judgeByAssignment(context: ApiContext, contributor: string, claimId: string, criteriaId: string, grade: string, evidenceUsed: string[], model = META.model) {
  expect((await work(context, contributor)).judging.assignment).toMatchObject({ claim_id: claimId, criteria_id: criteriaId });
  const result = await verdict(context, contributor, claimId, criteriaId, grade, evidenceUsed, model);
  expect(statusOf(result)).toBe("passed");
  return result;
}

/** One claim extracted by alice, with accepted criteria and one verified evidence item from frank's research. */
async function researchedClaim(context: ApiContext) {
  const claimId: string = (await extract(context, "alice", [PROMISE])).body.records.claims[0];
  const criteriaId = await acceptedCriteria(context, claimId);
  const researched = await research(context, "frank", claimId, criteriaId);
  expect(statusOf(researched)).toBe("passed");
  return { claimId, criteriaId, evidenceId: researched.body.records.evidence[0] as string };
}

describe("score rule: a contributed claim counts once two accounts have judged it", () => {
  it("shows the claim as soon as it publishes and counts it only when a second account's verdict joins", async () => {
    const context = makeContext();
    const { claimId, criteriaId, evidenceId } = await researchedClaim(context);
    expect(statusOf(await verdict(context, "frank", claimId, criteriaId, "true", [evidenceId]))).toBe("passed");

    let subject = await ada(context);
    expect(subject.claims).toHaveLength(1);
    expect(subject.claims[0]).toMatchObject({ id: claimId, outcome: "true", rationale: "Reasons of frank for true." });
    expect(subject.claims[0]!.checked).toEqual({
      verdicts: 1,
      model_families: ["anthropic"],
      one_contributor_did_every_step: false,
      source: "contributions",
      text: "1 verdict from 1 contributor, 1 model family (anthropic), model name as declared by the contributor" + NOT_YET_COUNTED_NOTE,
      counted_in_scores: false,
    });
    expect(NOT_YET_COUNTED_NOTE).toBe("; not yet counted in scores: needs a verdict from a second account");
    expect(subject).toMatchObject({ insufficient_record: true, n_resolved: 0, n_total_claims: 1 });
    expect(subject.score_ranges.overall.inputs).toMatchObject({ n_resolved: 0, weighted_claims: 0, verdicts_per_claim: null });

    await judgeByAssignment(context, "henry", claimId, criteriaId, "true", [evidenceId], "gpt-5.4");
    subject = await ada(context);
    expect(subject.claims[0]!.checked).toEqual({
      verdicts: 2,
      model_families: ["anthropic", "openai"],
      one_contributor_did_every_step: false,
      source: "contributions",
      text: "2 verdicts from 2 contributors, 2 model families (anthropic, openai), model names as declared by the contributors",
    });
    expect(subject).toMatchObject({ n_resolved: 1, n_total_claims: 1 });
    expect(subject.score_ranges.overall.inputs).toMatchObject({ n_resolved: 1, verdicts_per_claim: { min: 2, median: 2, max: 2 } });
  });

  it("does not count a claim on which one account gave verdicts from several models, or under a changed login", async () => {
    const context = makeContext();
    const { claimId, criteriaId, evidenceId } = await researchedClaim(context);
    expect(statusOf(await verdict(context, "frank", claimId, criteriaId, "true", [evidenceId], "claude-opus-5-5"))).toBe("passed");
    // A second model from the same account is a second verdict, and still one account.
    expect(statusOf(await verdict(context, "frank", claimId, criteriaId, "true", [evidenceId], "gpt-5.4"))).toBe("passed");
    let subject = await ada(context);
    expect(subject.claims[0]!.checked).toMatchObject({
      verdicts: 2,
      counted_in_scores: false,
      text: "2 verdicts from 1 contributor (counted as 1), 2 model families (anthropic, openai), model names as declared by the contributor" + NOT_YET_COUNTED_NOTE,
    });
    expect(subject.n_resolved).toBe(0);

    // The account renames itself on GitHub and judges again with a third model: it is still the one account.
    await rename(context, "frank", "frank-renamed");
    const renamed = await verdict(context, "frank-renamed", claimId, criteriaId, "true", [evidenceId], "gemini-3-pro");
    // The research under the earlier login is this account's: no assignment is needed, and the verdict is recorded as not independent of the claim.
    expect(renamed.body.contribution.check_results).toMatchObject({ status: "passed", judge_independent_of_claim: false });
    expect((await evidenceOf(context, claimId)).publication.label).toMatchObject({ verdicts: 3, contributors: 1, counted_verdicts: 1 });
    subject = await ada(context);
    expect(subject.claims[0]!.checked).toMatchObject({ verdicts: 3, counted_in_scores: false });
    expect(subject.claims[0]!.checked!.text).toContain("3 verdicts from 1 contributor (counted as 1)");
    expect(subject.claims[0]!.checked!.text.endsWith(NOT_YET_COUNTED_NOTE)).toBe(true);
    expect(subject).toMatchObject({ insufficient_record: true, n_resolved: 0 });
    expect(subject.score_ranges.overall.inputs.n_resolved).toBe(0);
  });

  it("counts an imported claim on Etak Labs' verdict alone, beside a contributed claim that does not count yet", async () => {
    const context = makeContext(IMPORTED);
    const { claimId, criteriaId, evidenceId } = await researchedClaim(context);
    expect(statusOf(await verdict(context, "frank", claimId, criteriaId, "false", [evidenceId]))).toBe("passed");
    let subject = await ada(context);
    // Only the contributed claim is shown (the fixture has no static page for the imported one); only the imported one is scored.
    expect(subject.claims.map((claim) => [claim.id, claim.checked?.counted_in_scores])).toEqual([[claimId, false]]);
    expect(subject.n_resolved).toBe(1);
    expect(subject.score_ranges.overall.inputs).toMatchObject({ n_resolved: 1, verdicts_per_claim: { min: 1, median: 1, max: 1 } });

    // A contributed verdict joins the imported claim: it counts with the panel's grade, as before.
    const imported = await research(context, "frank", "c_judged", "cr_judged");
    expect(statusOf(await verdict(context, "frank", "c_judged", "cr_judged", "mostly_true", [imported.body.records.evidence[0]]))).toBe("passed");
    subject = await ada(context);
    const joined = subject.claims.find((claim) => claim.id === "c_judged")!;
    expect(joined.outcome).toBe("mostly_true");
    expect(joined.checked).not.toHaveProperty("counted_in_scores");
    expect(joined.checked!.text).not.toContain("not yet counted");
    expect(subject.n_resolved).toBe(1);
    expect(subject.score_ranges.overall.inputs).toMatchObject({ n_resolved: 1, verdicts_per_claim: { min: 2, median: 2, max: 2 } });
  });
  it("does not count a claim sent in on its own until its source has been extracted in full", async () => {
    const context = makeContext();
    const claimId: string = (await extract(context, "alice", [PROMISE], "single_submission")).body.records.claims[0];
    const criteriaId = await acceptedCriteria(context, claimId);
    const evidenceId: string = (await research(context, "frank", claimId, criteriaId)).body.records.evidence[0];
    expect(statusOf(await verdict(context, "frank", claimId, criteriaId, "true", [evidenceId]))).toBe("passed");
    await judgeByAssignment(context, "henry", claimId, criteriaId, "true", [evidenceId], "gpt-5.4");

    // Two accounts have judged it, and it is still a statement somebody picked out of an unread source.
    let subject = await ada(context);
    let claim = subject.claims.find((item) => item.id === claimId)!;
    expect(claim.checked).toMatchObject({ verdicts: 2, counted_in_scores: false });
    expect(claim.checked!.text.endsWith(NOT_YET_COUNTED_SINGLE_NOTE)).toBe(true);
    expect(subject.n_resolved).toBe(0);

    // A full extraction of the source completes it, and the claim counts.
    expect(statusOf(await extract(context, "carol", [PROMISE, MARKETS]))).toBe("passed");
    subject = await ada(context);
    claim = subject.claims.find((item) => item.id === claimId)!;
    expect(claim.checked).not.toHaveProperty("counted_in_scores");
    expect(subject.n_resolved).toBe(1);
  });

  it("does not count an imported claim that has no Etak Labs verdict on its panel until two accounts have judged it", async () => {
    // The imported verdict is not_yet_due, which is left off the panel: the claim has imported criteria and no verdict that counts.
    const context = makeContext({ ...IMPORTED, verdicts: [{ ...IMPORTED_VERDICT, grade: "not_yet_due" }] });
    const pooled = await research(context, "frank", "c_judged", "cr_judged");
    const evidenceId = pooled.body.records.evidence[0];
    expect(statusOf(await verdict(context, "frank", "c_judged", "cr_judged", "false", [evidenceId]))).toBe("passed");
    let subject = await ada(context);
    let claim = subject.claims.find((item) => item.id === "c_judged")!;
    expect(claim.outcome).toBe("false");
    expect(claim.checked).toMatchObject({ verdicts: 1, counted_in_scores: false });
    expect(claim.checked!.text.endsWith(NOT_YET_COUNTED_NOTE)).toBe(true);
    expect(subject.n_resolved).toBe(0);

    // A second account's verdict makes it count.
    expect((await work(context, "grace")).judging.assignment).toMatchObject({ claim_id: "c_judged" });
    expect(statusOf(await verdict(context, "grace", "c_judged", "cr_judged", "false", [evidenceId]))).toBe("passed");
    subject = await ada(context);
    claim = subject.claims.find((item) => item.id === "c_judged")!;
    expect(claim.checked).not.toHaveProperty("counted_in_scores");
    expect(subject.n_resolved).toBe(1);
  });
});

describe("judging without an assignment", () => {
  it("is open only to the account whose extraction produced the claim or whose research put verified evidence in its pool", async () => {
    const context = makeContext();
    const first: string = (await extract(context, "alice", [PROMISE])).body.records.claims[0];
    const second: string = (await extract(context, "bob", [MARKETS])).body.records.claims[0];
    const firstCriteria = await acceptedCriteria(context, first);
    const secondCriteria = await acceptedCriteria(context, second);
    const evidenceId: string = (await research(context, "frank", first, firstCriteria)).body.records.evidence[0];
    const secondEvidence: string = (await research(context, "frank", second, secondCriteria)).body.records.evidence[0];
    const refused = "was not assigned";

    // dave wrote the criteria of both claims: that no longer opens them to his verdict.
    const author = await verdict(context, "dave", first, firstCriteria, "false", [evidenceId]);
    expect(statusOf(author)).toBe("failed");
    expect(errorsOf(author)).toContain(refused);
    expect(errorsOf(author)).toContain("your own accepted extraction produced");
    expect(errorsOf(author)).toContain("your own accepted research");

    // gina's extraction of the document is empty, carol's repeats a quote already on record, and
    // bob's produced the other claim: none of them produced this claim.
    const empty = await extract(context, "gina", []);
    expect(empty.status).toBe(201);
    expect(statusOf(empty)).not.toBe("failed");
    expect(empty.body.records.claims).toEqual([]);
    const repeated = await extract(context, "carol", [PROMISE]);
    expect(statusOf(repeated)).toBe("passed");
    expect(repeated.body.records.claims).toEqual([]);
    for (const outsider of ["gina", "carol", "bob"]) {
      const result = await verdict(context, outsider, first, firstCriteria, "false", [evidenceId]);
      expect(statusOf(result)).toBe("failed");
      expect(errorsOf(result)).toContain(refused);
    }

    // ivan's research put nothing into the pool: its only quote is not on the page.
    const nothing = await research(context, "ivan", first, firstCriteria, "The company shipped nine million units in 2025");
    expect(nothing.body.records.evidence).toEqual([]);
    expect(errorsOf(await verdict(context, "ivan", first, firstCriteria, "false", [evidenceId]))).toContain(refused);
    expect((await evidenceOf(context, first)).publication).toEqual({ status: "unpublished" });

    // What each account may judge of its own accord, as GET /api/work lists it.
    const own = async (login: string) => (await work(context, login)).judging.own_claims.map((claim: any) => claim.claim_id);
    expect(await own("bob")).toEqual([second]);
    expect(await own("dave")).toEqual([]);
    expect(await own("gina")).toEqual([]);
    expect((await work(context, "dave")).judging.how).toContain("Writing criteria for a claim does not open it to your verdict");

    // alice's extraction produced the claim, and frank's research holds an item in its pool: both judge without an assignment.
    expect(statusOf(await verdict(context, "alice", first, firstCriteria, "true", [evidenceId], "gpt-5.4"))).toBe("passed");
    expect(statusOf(await verdict(context, "frank", first, firstCriteria, "true", [evidenceId]))).toBe("passed");
    expect(statusOf(await verdict(context, "frank", second, secondCriteria, "true", [secondEvidence]))).toBe("passed");
    expect((await evidenceOf(context, first)).publication.label).toMatchObject({ verdicts: 2, contributors: 2 });
  });

  it("stops counting research once the criteria it was done under are replaced", async () => {
    const context = makeContext();
    const claimId: string = (await extract(context, "alice", [PROMISE])).body.records.claims[0];
    const v1 = await acceptedCriteria(context, claimId);
    expect(statusOf(await research(context, "frank", claimId, v1))).toBe("passed");
    const v2 = await acceptedCriteria(context, claimId, "2026-01-31", v1);
    const evidenceId: string = (await research(context, "judy", claimId, v2)).body.records.evidence[0];

    // frank's evidence sits under the replaced criteria, so the pool under the current ones holds none of his work.
    const stale = await verdict(context, "frank", claimId, v2, "true", [evidenceId]);
    expect(statusOf(stale)).toBe("failed");
    expect(errorsOf(stale)).toContain("was not assigned");
    expect((await work(context, "frank")).judging.own_claims).toEqual([]);
    expect(statusOf(await verdict(context, "judy", claimId, v2, "true", [evidenceId]))).toBe("passed");
  });
});

describe("a verdict needs something to judge", () => {
  it("refuses a verdict while the claim's pool holds no verified evidence", async () => {
    const context = makeContext();
    const claimId: string = (await extract(context, "alice", [PROMISE])).body.records.claims[0];
    const criteriaId = await acceptedCriteria(context, claimId);
    expect((await work(context)).claims_needing_verdicts.total).toBe(0);

    // alice extracted the claim, so only the empty pool stands between her and a verdict.
    const early = await verdict(context, "alice", claimId, criteriaId, "true", []);
    expect(early.status).toBe(201);
    expect(statusOf(early)).toBe("failed");
    expect(errorsOf(early)).toContain("has no verified evidence in its pool under criteria " + criteriaId);
    expect(errorsOf(early)).not.toContain("was not assigned");
    // Research whose quotes all fail leaves the pool empty, and the verdict is still refused.
    await research(context, "ivan", claimId, criteriaId, "The company shipped nine million units in 2025");
    expect(errorsOf(await verdict(context, "alice", claimId, criteriaId, "unresolvable", []))).toContain("has no verified evidence");
    expect((await evidenceOf(context, claimId)).publication).toEqual({ status: "unpublished" });
    expect(await adaOrNull(context)).toBeNull();

    // An auditor's verdict is a spot-check re-run, not a verdict on the panel: the rule is for the open pipeline.
    const rerun = await verdict(context, "etak-labs", claimId, criteriaId, "true", [], "gpt-5.4", AUDITOR);
    expect(rerun.body.contribution).toMatchObject({ contributor_role: "auditor" });
    expect(errorsOf(rerun)).not.toContain("has no verified evidence");

    const evidenceId: string = (await research(context, "frank", claimId, criteriaId)).body.records.evidence[0];
    expect(statusOf(await verdict(context, "alice", claimId, criteriaId, "true", [evidenceId]))).toBe("passed");
  });

  it("refuses a verdict before the criteria's judge_at date, whatever its grade, and accepts one on that date", async () => {
    const context = makeContext();
    const claimId: string = (await extract(context, "alice", [PROMISE])).body.records.claims[0];
    // The clock reads 3 December 2026: these criteria are due the day after.
    const tomorrow = await acceptedCriteria(context, claimId, "2026-12-04");
    const evidenceId: string = (await research(context, "frank", claimId, tomorrow)).body.records.evidence[0];
    expect((await work(context)).claims_needing_verdicts.total).toBe(0);
    for (const grade of ["true", "not_yet_due", "unresolvable"]) {
      const early = await verdict(context, "frank", claimId, tomorrow, grade, [evidenceId]);
      expect(statusOf(early)).toBe("failed");
      expect(errorsOf(early)).toContain("is not due: criteria " + tomorrow + " set judge_at 2026-12-04, and the verdict was submitted on 2026-12-03");
      expect(errorsOf(early)).not.toContain("was not assigned");
    }
    expect((await evidenceOf(context, claimId)).publication).toEqual({ status: "unpublished" });

    // Criteria due today can be judged today.
    const today = await acceptedCriteria(context, claimId, "2026-12-03", tomorrow);
    const again: string = (await research(context, "frank", claimId, today)).body.records.evidence[0];
    expect((await work(context)).claims_needing_verdicts.items.map((claim: any) => claim.claim_id)).toEqual([claimId]);
    expect(statusOf(await verdict(context, "frank", claimId, today, "true", [again]))).toBe("passed");
  });
});

describe("stable identity: an account is its GitHub id, not its login", () => {
  it("derives one key per account", () => {
    expect(accountKeyOf("alice", { verified: true, method: "github", github_id: 42, tier: "github_verified" } as any)).toBe("gh_42");
    expect(accountKeyOf("Alice-Renamed", { verified: true, method: "github", github_id: 42 } as any)).toBe("gh_42");
    expect(accountKeyOf("etak-labs", { verified: true, method: "auditor_key" })).toBe("etak-labs");
    // Records stored before sign-in existed carry no verified id: the name itself, compared without case.
    expect(accountKeyOf("OldTimer", { verified: false, method: "self_declared" } as any)).toBe("oldtimer");
    expect(accountKeyOf("OldTimer", undefined)).toBe("oldtimer");
    expect(accountKeyOf("alice", { method: "github" })).toBe("alice");
    const stored = { contribution: { contributor: "bob" }, identity: { verified: true, method: "github", github_id: 7, tier: "github_verified" } } as unknown as StoredContribution;
    expect(accountOf(stored)).toBe("gh_7");
  });

  it("gives a renamed login no second verdict from the same model, and keeps its own work its own", async () => {
    const context = makeContext();
    const { claimId, criteriaId, evidenceId } = await researchedClaim(context);
    expect(statusOf(await verdict(context, "frank", claimId, criteriaId, "true", [evidenceId]))).toBe("passed");

    await rename(context, "frank", "frank-renamed");
    const again = await verdict(context, "frank-renamed", claimId, criteriaId, "false", [evidenceId]);
    if (again.status === 409) expect(again.body.error).toContain("already judged");
    else {
      expect(statusOf(again)).toBe("failed");
      expect(errorsOf(again)).toContain("frank-renamed already judged claim " + claimId);
      // The research done under the earlier login is still this account's, so no assignment was needed.
      expect(errorsOf(again)).not.toContain("was not assigned");
    }
    const published = await evidenceOf(context, claimId);
    expect(published.publication).toMatchObject({ status: "published", grade: "true", label: { verdicts: 1, contributors: 1 } });
    // The work list no longer offers the account a claim it judged under its earlier login.
    const open = await work(context, "frank-renamed");
    expect(open.judging.assignment).toBeNull();
    expect(open.judging.own_claims).toEqual([]);
    // Names shown are the account's latest login; the two logins are one contributor in the provenance.
    expect(published.provenance.steps).toMatchObject({ research: ["frank-renamed"], verdict: ["frank-renamed"] });
    expect(published.provenance.multi_step_contributors).toEqual([{ contributor: "frank-renamed", steps: ["research", "verdict"] }]);
  });

  it("reserves the one verdict slot of a judge under the account, not the login", async () => {
    const context = makeContext();
    const { claimId, criteriaId, evidenceId } = await researchedClaim(context);
    const account = "gh_" + githubIds.get("frank");
    await rename(context, "frank", "frank-renamed");
    // Several copies arrive together and all read the record before any is stored: the atomic slot lets one through.
    const answers = await Promise.all([1, 2, 3].map(() => verdict(context, "frank-renamed", claimId, criteriaId, "true", [evidenceId])));
    expect(answers.filter((answer) => answer.status === 201 && statusOf(answer) === "passed")).toHaveLength(1);
    const state = await loadState(context.store, await context.seed());
    const verdicts = state.contributions.filter((stored) => stored.contribution.kind === "verdict" && stored.contribution.check_results.status === "passed");
    expect(verdicts.map(accountOf)).toEqual([account]);
    // The slot is named from the account key, so the same account under any login meets the same slot.
    const slot = "verdict-slots/" + sha256Text([claimId, criteriaId, judgeKey(account, META.model)].join("\n")) + ".json";
    expect(await context.store.list("verdict-slots/")).toEqual([slot]);
    expect(slot).not.toBe("verdict-slots/" + sha256Text([claimId, criteriaId, judgeKey("frank-renamed", META.model)].join("\n")) + ".json");
  });

  it("does not let an account review criteria it wrote, or review the same criteria twice, under a new login", async () => {
    const context = makeContext();
    const claimId: string = (await extract(context, "alice", [PROMISE])).body.records.claims[0];
    const criteriaId = await writeCriteria(context, "dave", claimId);
    await rename(context, "dave", "dave-renamed");
    const own = await review(context, "dave-renamed", claimId, criteriaId);
    expect(statusOf(own)).toBe("failed");
    expect(errorsOf(own)).toContain("wrote criteria " + criteriaId + " and cannot review them");
    // The criteria are still waiting for a review from another account.
    expect((await work(context)).criteria_needing_review.items.map((item: any) => item.criteria_id)).toEqual([criteriaId]);
    expect(statusOf(await research(context, "frank", claimId, criteriaId))).toBe("failed");

    expect(statusOf(await review(context, "erin", claimId, criteriaId, "revise"))).toBe("passed");
    await rename(context, "erin", "erin-renamed");
    const twice = await review(context, "erin-renamed", claimId, criteriaId, "accept");
    expect(statusOf(twice)).toBe("failed");
    expect(errorsOf(twice)).toContain("already reviewed criteria " + criteriaId);
    const reviews = (await work(context)).claims_needing_criteria.items[0].turned_back.reviews;
    expect(reviews).toEqual({ accept: 0, revise: 1, reject: 0 });
  });

  it("keeps a judging assignment with the account through a rename, and draws no second one", async () => {
    const context = makeContext();
    const { claimId, criteriaId, evidenceId } = await researchedClaim(context);
    const assignment = (await work(context, "henry")).judging.assignment;
    expect(assignment).toMatchObject({ contributor: "henry", claim_id: claimId });
    expect(existsSync(join(dir, "assignments", "gh_" + githubIds.get("henry"), assignment.id + ".json"))).toBe(true);

    await rename(context, "henry", "henry-renamed");
    expect((await work(context, "henry-renamed")).judging.assignment).toEqual(assignment);
    expect(await context.store.list("assignments/")).toHaveLength(1);
    expect(statusOf(await verdict(context, "henry-renamed", claimId, criteriaId, "true", [evidenceId], "gpt-5.4"))).toBe("passed");
    // Having judged, the account is offered nothing more on this claim under either name.
    expect((await work(context, "henry-renamed")).judging.assignment).toBeNull();
  });

  it("reads an assignment stored under a login before this rule, for the same account only", async () => {
    const context = makeContext();
    const { claimId, criteriaId, evidenceId } = await researchedClaim(context);
    await keyOf(context, "kate");
    await keyOf(context, "mallory");
    const legacy = (login: string, githubId: number) => ({
      id: "as_legacy_" + login,
      contributor: login,
      claim_id: claimId,
      criteria_id: criteriaId,
      assigned_at: "2026-12-02T00:00:00.000Z",
      identity: { verified: true, method: "github", github_id: githubId, tier: "github_verified" },
    });
    await context.store.create("assignments/kate/as_legacy_kate.json", JSON.stringify(legacy("kate", githubIds.get("kate")!)));
    // The login "mallory" was held by another account when this assignment was issued.
    await context.store.create("assignments/mallory/as_legacy_mallory.json", JSON.stringify(legacy("mallory", 999_999)));

    expect(statusOf(await verdict(context, "kate", claimId, criteriaId, "true", [evidenceId]))).toBe("passed");
    const taken = await verdict(context, "mallory", claimId, criteriaId, "false", [evidenceId], "gpt-5.4");
    expect(statusOf(taken)).toBe("failed");
    expect(errorsOf(taken)).toContain("was not assigned");
  });

  it("applies the hourly limit to the account, whatever login it submits under", async () => {
    const context = makeContext(SEED, { rateLimitPerHour: 1 });
    expect((await extract(context, "zoe", [PROMISE])).status).toBe(201);
    await rename(context, "zoe", "zoe-renamed");
    expect((await extract(context, "zoe-renamed", [MARKETS])).status).toBe(429);
    expect((await extract(context, "yan", [MARKETS])).status).toBe(201);
  });

  it("loads verdicts stored before sign-in existed and counts each name as one account, without case", async () => {
    const context = makeContext();
    const { claimId, criteriaId, evidenceId } = await researchedClaim(context);
    const original = (await verdict(context, "frank", claimId, criteriaId, "true", [evidenceId])).body;
    const legacy = (suffix: string, contributor: string, model: string) => ({
      contribution: { ...original.contribution, id: original.contribution.id + suffix, contributor, model },
      identity: { verified: false, method: "self_declared" },
      quote_targets: original.quote_targets,
    });
    await context.store.create("contributions/legacy_a.json", JSON.stringify(legacy("_a", "OldTimer", "gpt-5.4")));
    await context.store.create("contributions/legacy_b.json", JSON.stringify(legacy("_b", "oldtimer", "gemini-3-pro")));
    // A stored duplicate of one judge (same name in another case, same model) is read as one verdict.
    await context.store.create("contributions/legacy_c.json", JSON.stringify(legacy("_c", "OLDTIMER", "gpt-5.4")));

    const published = await evidenceOf(context, claimId);
    expect(published.publication.label).toMatchObject({ verdicts: 3, contributors: 2, counted_verdicts: 2 });
    expect(published.publication.label.text).toContain("3 verdicts from 2 contributors (counted as 2)");
    const subject = await ada(context);
    expect(subject.claims[0]!.checked).not.toHaveProperty("counted_in_scores");
    expect(subject.n_resolved).toBe(1);
  });

  it("names one contributor for every step when an account did them all under two logins", async () => {
    const context = makeContext();
    const claimId: string = (await extract(context, "zoe", [PROMISE])).body.records.claims[0];
    const criteriaId = await writeCriteria(context, "zoe", claimId);
    expect(statusOf(await review(context, "erin", claimId, criteriaId))).toBe("passed");
    await rename(context, "zoe", "zoe-renamed");
    const evidenceId: string = (await research(context, "zoe-renamed", claimId, criteriaId)).body.records.evidence[0];
    expect(statusOf(await verdict(context, "zoe-renamed", claimId, criteriaId, "true", [evidenceId]))).toBe("passed");

    const provenance = (await evidenceOf(context, claimId)).provenance;
    expect(provenance.steps).toEqual({ extraction: ["zoe-renamed"], criteria: ["zoe-renamed"], research: ["zoe-renamed"], verdict: ["zoe-renamed"] });
    expect(provenance.one_contributor_did_every_step).toBe(true);
    const shown = (await ada(context)).claims[0]!.checked!;
    expect(shown.one_contributor_did_every_step).toBe(true);
    expect(shown.text).toBe("1 verdict from 1 contributor, 1 model family (anthropic), model name as declared by the contributor, one contributor did every step" + NOT_YET_COUNTED_NOTE);
    // The stored contributions keep the login they were submitted under.
    const listed = (await (await handleContributionsGet(new Request("http://localhost/api/contributions?kind=extraction"), context)).json()) as any;
    expect(listed.contributions[0].contribution.contributor).toBe("zoe");
  });

  it("draws an account's steps on one claim for spot checks at the raised rate, whichever login each was done under", async () => {
    const context = makeContext();
    // One step under each login: by name these are two contributors with one step each.
    const claimId: string = (await extract(context, "zoe", [PROMISE])).body.records.claims[0];
    const criteriaId = await acceptedCriteria(context, claimId);
    await rename(context, "zoe", "zoe-renamed");
    expect(statusOf(await research(context, "zoe-renamed", claimId, criteriaId))).toBe("passed");

    const run = await runSpotChecks(context, await loadState(context.store, await context.seed()), {
      rates: { extraction: 0, research: 0, verdict: 0 },
      multi_step_rates: { extraction: 1, research: 1, verdict: 1 },
    });
    expect(run.tasks_drawn).toHaveLength(2);
    const tasks = await loadSpotCheckTasks(context.store);
    expect(tasks.map((stored) => [stored.task.kind, stored.task.reasons])).toEqual([
      ["extraction", ["multi_step"]],
      ["research", ["multi_step"]],
    ]);
  });
});

describe("rationale and notes on the person's page", () => {
  it("never shows a rationale under a grade its judge did not give, and notes abstentions and not-yet-due verdicts", async () => {
    const context = makeContext();
    const { claimId, criteriaId, evidenceId } = await researchedClaim(context);
    const shown = async () => (await ada(context)).claims.find((claim) => claim.id === claimId)!;

    expect(statusOf(await verdict(context, "frank", claimId, criteriaId, "true", [evidenceId]))).toBe("passed");
    expect(await shown()).toMatchObject({ outcome: "true", rationale: "Reasons of frank for true.", judges_disagree: false, disagreement_note: null });

    // Opposite sides: mixed is published, and neither judge said mixed, so neither rationale stands under it.
    await judgeByAssignment(context, "henry", claimId, criteriaId, "false", [evidenceId], "gpt-5.4");
    const decision = (await evidenceOf(context, claimId)).publication;
    expect(decision).toMatchObject({ grade: "mixed", shown_alongside: ["true", "false"] });
    expect(await shown()).toMatchObject({ outcome: "mixed", rationale: "", judges_disagree: true, disagreement_note: "Other verdicts: true, false" });

    // A third committed verdict: the median is published with the rationale of the judge who gave that grade.
    await judgeByAssignment(context, "ivan", claimId, criteriaId, "mostly_true", [evidenceId], "gemini-3-pro");
    expect(await shown()).toMatchObject({ outcome: "mostly_true", rationale: "Reasons of ivan for mostly_true.", disagreement_note: "Other verdicts: true, false" });

    // A judge who finds the claim not yet due, and one who finds the evidence insufficient, are both noted.
    await judgeByAssignment(context, "judy", claimId, criteriaId, "not_yet_due", [evidenceId], "grok-4");
    expect(await shown()).toMatchObject({
      outcome: "mostly_true",
      rationale: "Reasons of ivan for mostly_true.",
      disagreement_note: "Other verdicts: true, false. 1 of 4 judges found the claim not yet due",
    });
    await judgeByAssignment(context, "kim", claimId, criteriaId, "unresolvable", [evidenceId], "mistral-large");
    expect(await shown()).toMatchObject({
      outcome: "mostly_true",
      rationale: "Reasons of ivan for mostly_true.",
      judges_disagree: true,
      disagreement_note: "Other verdicts: true, false. 1 of 5 judges found the evidence insufficient. 1 of 5 judges found the claim not yet due",
    });
  });

  it("notes a not-yet-due verdict beside a single committed one", async () => {
    const context = makeContext();
    const { claimId, criteriaId, evidenceId } = await researchedClaim(context);
    expect(statusOf(await verdict(context, "frank", claimId, criteriaId, "not_yet_due", [evidenceId]))).toBe("passed");
    // Every verdict says not yet due: nothing is published and nothing is shown.
    expect(await adaOrNull(context)).toBeNull();
    await judgeByAssignment(context, "henry", claimId, criteriaId, "true", [evidenceId], "gpt-5.4");
    expect((await ada(context)).claims[0]).toMatchObject({
      outcome: "true",
      rationale: "Reasons of henry for true.",
      judges_disagree: true,
      disagreement_note: "1 of 2 judges found the claim not yet due",
    });
  });
});

describe("judging queue order", () => {
  it("puts the claim judged by fewer accounts first, however many verdicts one account gave it", async () => {
    const context = makeContext();
    const [two, one]: string[] = (await extract(context, "alice", [PROMISE, MARKETS])).body.records.claims;
    const twoCriteria = await acceptedCriteria(context, two!);
    const oneCriteria = await acceptedCriteria(context, one!);
    const twoEvidence: string = (await research(context, "frank", two!, twoCriteria)).body.records.evidence[0];
    const oneEvidence: string = (await research(context, "frank", one!, oneCriteria)).body.records.evidence[0];

    // One account gives the second claim three verdicts under three model names.
    for (const model of ["claude-opus-5-5", "gpt-5.4", "gemini-3-pro"]) {
      expect(statusOf(await verdict(context, "frank", one!, oneCriteria, "true", [oneEvidence], model))).toBe("passed");
    }
    // Two accounts give the first claim one verdict each.
    await judgeByAssignment(context, "henry", two!, twoCriteria, "true", [twoEvidence], "gpt-5.4");
    await judgeByAssignment(context, "ivan", two!, twoCriteria, "true", [twoEvidence], "claude-opus-5-5");

    const open = await work(context);
    expect(open.claims_needing_verdicts.items).toEqual([
      { claim_id: one, criteria_id: oneCriteria, verdicts: 3, contributors: 1, model_families: ["anthropic", "google", "openai"], published: true },
      { claim_id: two, criteria_id: twoCriteria, verdicts: 2, contributors: 2, model_families: ["anthropic", "openai"], published: true },
    ]);
    expect(open.ordering).toContain("how many different accounts have judged them");
    // The next judge is sent to the claim only one account has judged, although it holds more verdicts.
    expect((await work(context, "judy")).judging.assignment).toMatchObject({ claim_id: one, criteria_id: oneCriteria });
  });
});

describe("reserved and taken addresses", () => {
  const newPerson = (context: ApiContext, slug: string, personId = "s_new") =>
    submit(context, {
      contributor: "alice",
      kind: "source",
      payload: { person_id: personId, person: { id: personId, slug, name: "New Person", kind: "person", public_links: {} }, sources: [{ url: KEYNOTE, sample_quote: PROMISE }] },
    });

  it("refuses a new person whose slug is one of the site's own addresses or already leads to someone", async () => {
    const context = makeContext();
    const imported = getAllSubjects()[0]!;
    const cases: [string, string][] = [
      ["about", "an address of the site itself"],
      ["api", "an address of the site itself"],
      ["claims", "an address of the site itself"],
      ["ada-example", "already the slug of person s_ada"],
      ["adaex", "already a handle or alias of person s_ada"],
      ["lovelace", "already a handle or alias of person s_ada"],
      [imported.slug, "already an address of person " + imported.id],
    ];
    for (const [slug, reason] of cases) {
      const refused = await newPerson(context, slug);
      expect(refused.status).toBe(422);
      expect(refused.body.error).toBe("The new person's slug is not available");
      expect(refused.body.errors.join(" ")).toContain(reason);
    }
    expect(await context.store.list("persons/")).toEqual([]);
    expect(await context.store.list("contributions/")).toEqual([]);

    const added = await newPerson(context, "new-person");
    expect(added.status).toBe(201);
    expect(statusOf(added)).toBe("passed");
    expect(added.body.records.persons).toEqual(["s_new"]);
    // The slug now leads to that person, so a second person cannot take it.
    const second = await newPerson(context, "new-person", "s_other");
    expect(second.status).toBe(422);
    expect(second.body.errors.join(" ")).toContain("already the slug of person s_new");
    // Adding sources to an existing person is unaffected.
    const more = await submit(context, { contributor: "alice", kind: "source", payload: { person_id: "s_new", sources: [{ url: KEYNOTE, sample_quote: MARKETS }] } });
    expect(more.status).toBe(201);
  });
});
