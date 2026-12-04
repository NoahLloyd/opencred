/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { recomputePersonScores, type Claim, type Document, type Person, type SpotCheckResult } from "@opencred/core";
import { HostRateLimiter, PageArchiver, PageFetcher, type TransportRequest, type TransportResponse, type VerifierClock } from "@opencred/verifier";
import { issueAgentKey } from "../src/lib/contributions/auth";
import { handleSignInCallback, handleSignInStart } from "../src/lib/contributions/github-sign-in";
import { RecordStoreArchiveStore } from "../src/lib/contributions/archive-store";
import {
  handleClaimEvidenceGet,
  handleContributionsGet,
  handleContributionsPost,
  handleCronGet,
  handleMaintainerFlagsGet,
  handleMcpGet,
  handleMcpRequest,
  handleSpotChecksGet,
  handleWhoAmIGet,
  handleWorkGet,
} from "../src/lib/contributions/handlers";
import { accountFlags, runSpotChecks } from "../src/lib/contributions/oversight";
import { getLiveSubjects, resolveLiveSubjectParam } from "../src/lib/live-subjects";
import { getAllSubjects } from "../src/lib/subjects";
import { loadEtakSeed, type SeedRecords } from "../src/lib/contributions/seed";
import { loadState, type StoredContribution } from "../src/lib/contributions/state";
import type { ApiContext } from "../src/lib/contributions/service";
import { FileSystemRecordStore, RecordExistsError, storeFromEnvironment } from "../src/lib/contributions/store";

const KEYNOTE = "https://news.example/keynote";
const REPORT = "https://stats.example/report";
const PAGES: Record<string, string> = {
  [KEYNOTE]: "<html><body><p>Thank you all for coming. We will ship two million units in 2025, and we will open 14 new markets.</p></body></html>",
  [REPORT]: "<html><body><p>The company shipped 2.1 million units in 2025, according to its annual filing.</p></body></html>",
};

const ADA: Person = { id: "s_ada", slug: "ada-example", name: "Ada Example", kind: "person", public_links: {} };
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
const SEED: SeedRecords = { persons: [ADA], documents: [PENDING_KEYNOTE], claims: [], criteria: [] };

/** A clock that moves one second on every reading, so every submission gets a later timestamp. */
class SteppingClock implements VerifierClock {
  private time = Date.parse("2026-12-03T12:00:00.000Z");
  now(): Date {
    this.time += 1000;
    return new Date(this.time);
  }
  async sleep(): Promise<void> {}
}

let dir: string;
let fetched: string[];

function makeContext(seed: SeedRecords = SEED): ApiContext {
  const store = new FileSystemRecordStore(dir);
  const archiveStore = new RecordStoreArchiveStore(store);
  const clock = new SteppingClock();
  const transport = async (request: TransportRequest): Promise<TransportResponse> => {
    fetched.push(request.url.href);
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
  };
}

beforeEach(() => {
  keys = new Map();
  dir = mkdtempSync(join(tmpdir(), "opencred-api-"));
  fetched = [];
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const META = { model: "claude-opus-5-5", harness: { name: "claude-code", version: "2.1.0" }, method_version: "mv_0123456789abcdef" };

function post(context: ApiContext, body: unknown, headers: Record<string, string> = {}) {
  const request = new Request("http://localhost/api/contributions", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });
  return handleContributionsPost(request, context);
}

let keys: Map<string, string>;

/** The agent key of a signed-in GitHub account with this login, signing them in on first use. */
async function keyFor(context: ApiContext, login: string): Promise<string> {
  const known = keys.get(login);
  if (known) return known;
  const issued = await issueAgentKey(
    context.store,
    { github_id: 1000 + keys.size, login },
    { now: new Date("2026-12-01T00:00:00Z"), randomHex: (bytes) => (keys.size + 1).toString(16).padStart(bytes * 2, "a"), auditorKeys: context.auditorKeys },
  );
  if (!issued.ok) throw new Error(issued.error);
  keys.set(login, issued.key);
  return issued.key;
}

/** Submits as the signed-in account named by body.contributor, unless the test sends its own Authorization header. */
async function submit(context: ApiContext, body: Record<string, unknown>, headers: Record<string, string> = {}) {
  if (!("authorization" in headers) && typeof body.contributor === "string") headers = { ...headers, authorization: "Bearer " + (await keyFor(context, body.contributor)) };
  const response = await post(context, { ...META, ...body }, headers);
  return { status: response.status, body: (await response.json()) as any };
}

async function work(context: ApiContext, contributor?: string) {
  const headers: Record<string, string> = contributor ? { authorization: "Bearer " + (await keyFor(context, contributor)) } : {};
  return (await (await handleWorkGet(new Request("http://localhost/api/work", { headers }), context)).json()) as any;
}

async function contributions(context: ApiContext, query = "") {
  return (await (await handleContributionsGet(new Request("http://localhost/api/contributions" + query), context)).json()) as any;
}

function extraction(contributor: string, intake_kind: "single_submission" | "document_extraction", quotes: string[]) {
  return {
    contributor,
    kind: "extraction",
    payload: {
      person_id: "s_ada",
      document_id: "d_keynote",
      intake_kind,
      claims: quotes.map((quote) => ({
        quote,
        said_on: { date: "2024-03-01", precision: "day" },
        claim_type: "promise",
        proposition: "Ada Example's company would ship two million units in 2025.",
        due_date: { date: "2025", precision: "year" },
        stated_probability: null,
        hedging: null,
        topic: "shipments",
      })),
    },
  };
}

const PROMISE = "We will ship two million units in 2025";

describe("POST /api/contributions", () => {
  it("rejects malformed, schema-invalid and badly identified contributions without storing them", async () => {
    const context = makeContext();
    expect((await post(context, "{not json")).status).toBe(400);
    const invalid = await submit(context, { contributor: "alice", kind: "extraction", payload: { person_id: "s_ada" } });
    expect(invalid.status).toBe(400);
    expect(invalid.body.errors.length).toBeGreaterThan(0);
    const noKey = await submit(context, extraction("alice", "single_submission", [PROMISE]), { authorization: "" });
    expect(noKey.status).toBe(401);
    expect(noKey.body.error).toContain("/api/auth/github");
    expect((await submit(context, extraction("alice", "single_submission", [PROMISE]), { authorization: "Bearer oc_" + "0".repeat(48) })).status).toBe(401);
    const otherName = await submit(context, extraction("mallory", "single_submission", [PROMISE]), { authorization: "Bearer " + (await keyFor(context, "alice")) });
    expect(otherName.status).toBe(400);
    expect(otherName.body.error).toContain("does not match the key's account, alice");
    const unknown = await submit(context, {
      contributor: "alice",
      kind: "criteria_review",
      payload: { claim_id: "c_missing", criteria_id: "cr_missing", decision: "accept", notes: "Fine." },
    });
    expect(unknown.status).toBe(422);
    expect(unknown.body.errors).toContain("claim c_missing not found");
    expect((await contributions(context)).total).toBe(0);
    expect(fetched).toEqual([]);
  });

  it("stores a valid contribution with server-set id, time and checks, under the verified GitHub identity", async () => {
    const context = makeContext();
    const result = await submit(context, {
      ...extraction("alice", "single_submission", [PROMISE]),
      id: "ct_mine",
      submitted_at: "2020-01-01T00:00:00Z",
      check_results: { status: "passed" },
      contributor_role: "auditor",
    });
    expect(result.status).toBe(201);
    expect(result.body.contribution.contributor_role).toBe("contributor");
    const { contribution, identity } = result.body;
    expect(contribution.id).toMatch(/^ct_20261203T\d{9}Z_[0-9a-f]{8}$/);
    expect(contribution.id).not.toBe("ct_mine");
    expect(contribution.submitted_at.startsWith("2026-12-03T12:00:")).toBe(true);
    expect(contribution.contributor).toBe("alice");
    expect(contribution.model).toBe("claude-opus-5-5");
    expect(contribution.harness).toEqual({ name: "claude-code", version: "2.1.0" });
    expect(contribution.check_results.status).toBe("passed");
    expect(contribution.check_results.quote_checks[0].verified).toBe(true);
    expect(identity).toEqual({ verified: true, method: "github", github_id: 1000, tier: "github_verified" });
    expect(fetched).toEqual([KEYNOTE]);

    const listed = await contributions(context);
    expect(listed.total).toBe(1);
    expect(listed.contributions[0].identity.verified).toBe(true);

    const unnamed = await post(context, { ...META, ...extraction("alice", "single_submission", [PROMISE]), contributor: undefined }, { authorization: "Bearer " + (await keyFor(context, "alice")) });
    expect(((await unnamed.json()) as any).contribution.contributor).toBe("alice");
  });

  it("stores a contribution whose quotes all fail, as failed, and adds no records", async () => {
    const context = makeContext();
    const result = await submit(context, extraction("alice", "single_submission", ["We will ship ten million units"]));
    expect(result.status).toBe(201);
    expect(result.body.contribution.check_results.status).toBe("failed");
    expect(result.body.records.claims).toEqual([]);
    expect((await work(context)).documents_needing_extraction.items[0].single_claim_submitted).toBe(false);
  });
});

describe("single-claim rule", () => {
  it("queues the document for one full extraction and holds the claim out of scores until then", async () => {
    const context = makeContext();
    const single = await submit(context, extraction("alice", "single_submission", [PROMISE]));
    expect(single.body.records.claims).toHaveLength(1);
    const claimPath = join(dir, "claims", single.body.records.claims[0] + ".json");
    const claim = (await Bun.file(claimPath).json()) as Claim;
    expect(claim.intake_kind).toBe("single_submission");
    expect(claim.context).toContain("Thank you all for coming.");

    let queue = (await work(context)).documents_needing_extraction;
    expect(queue.items[0]).toMatchObject({ document_id: "d_keynote", single_claim_submitted: true, extractions_needed: 1, archive_status: "archived" });

    const scores = async () => {
      const document = (await Bun.file(join(dir, "documents", "d_keynote.json")).json()) as Document;
      return recomputePersonScores([claim], [{ claim_id: claim.id, grade: "true" }], { seed: "s" }, [document]);
    };
    expect((await scores()).incomplete_extraction_claim_ids).toEqual([claim.id]);

    await submit(context, extraction("bob", "document_extraction", [PROMISE, "we will open 14 new markets"]));
    queue = (await work(context)).documents_needing_extraction;
    expect(queue.items.find((d: { document_id: string }) => d.document_id === "d_keynote")).toBeUndefined();
    const after = await scores();
    expect(after.incomplete_extraction_claim_ids).toEqual([]);
    expect(after.sample.sampled.map((c) => c.id)).toEqual([claim.id]);
  });
});

describe("extraction comparison", () => {
  it("completes a document on its first full extraction and keeps it complete when a later one differs", async () => {
    const context = makeContext();
    const document = async () => (await Bun.file(join(dir, "documents", "d_keynote.json")).json()) as Document;
    await submit(context, extraction("bob", "document_extraction", [PROMISE, "we will open 14 new markets"]));
    expect((await document()).extraction_complete).toBe(true);
    await submit(context, extraction("carol", "document_extraction", [PROMISE]));
    expect((await document()).extraction_complete).toBe(true);
    const queue = (await work(context)).documents_needing_extraction;
    expect(queue.items.find((d: { document_id: string }) => d.document_id === "d_keynote")).toBeUndefined();
  });
});

describe("method version", () => {
  it("refuses a contribution declaring another method version, storing and fetching nothing", async () => {
    const context = makeContext();
    const stale = await submit(context, { ...extraction("alice", "single_submission", [PROMISE]), method_version: "mv_ffffffffffffffff" });
    expect(stale.status).toBe(409);
    expect(stale.body.method_version).toBe(META.method_version);
    expect(stale.body.error).toContain("mv_ffffffffffffffff");
    expect((await contributions(context)).total).toBe(0);
    expect(fetched).toEqual([]);
    expect((await work(context)).method_version).toBe(META.method_version);
  });

  it("stores the server's method version on every contribution and on criteria built from them", async () => {
    const context = makeContext();
    const result = await submit(context, extraction("alice", "single_submission", [PROMISE]));
    expect(result.status).toBe(201);
    expect(result.body.contribution.method_version).toBe(context.methodVersion);
  });
});

describe("criteria, research, judging and verdict visibility", () => {
  it("runs a claim from criteria to a published verdict, hiding verdicts until it publishes", async () => {
    const context = makeContext();
    const extracted = await submit(context, extraction("alice", "document_extraction", [PROMISE]));
    const claimId: string = extracted.body.records.claims[0];
    expect((await work(context)).claims_needing_criteria.items.map((c: { claim_id: string }) => c.claim_id)).toEqual([claimId]);

    const criteria = await submit(context, {
      contributor: "dave",
      kind: "criteria",
      payload: {
        claim_id: claimId,
        grade_standards: {
          true: "Two million or more units shipped in 2025.",
          mostly_true: "Between 1.8 and 2 million units shipped in 2025.",
          mixed: "Between 1.5 and 1.8 million units shipped in 2025.",
          mostly_false: "Between 1 and 1.5 million units shipped in 2025.",
          false: "Fewer than 1 million units shipped in 2025.",
        },
        judge_at: "2026-01-31",
        evidence_needed: ["Company filing with 2025 unit shipments"],
      },
    });
    expect(criteria.body.contribution.check_results.status).toBe("passed");
    const criteriaId = "cr_" + criteria.body.contribution.id.slice(3);
    expect((await work(context)).criteria_needing_review.items[0]).toMatchObject({ claim_id: claimId, criteria_id: criteriaId });

    const review = (contributor: string) =>
      submit(context, { contributor, kind: "criteria_review", payload: { claim_id: claimId, criteria_id: criteriaId, decision: "accept", notes: "Clear bands." } });
    const own = await review("dave");
    expect(own.body.contribution.check_results.status).toBe("failed");
    expect(own.body.contribution.check_results.errors.join(" ")).toContain("cannot review");
    expect((await review("erin")).body.contribution.check_results.status).toBe("passed");

    // A contributor's review is recorded, but only the reviewer slot's review opens the claim to evidence.
    let waiting = (await work(context)).criteria_needing_review.items[0];
    expect(waiting).toMatchObject({ criteria_id: criteriaId, reviews: { accept: 1, revise: 0, reject: 0 }, awaiting_reviewers: ["etak-labs"] });
    expect((await work(context)).criteria_reviewer_slots[0]).toMatchObject({ id: "etak-labs", kind: "automated", prompt: "agent/prompts/criteria_rubric_review.md", required: true });
    const early = await submit(context, {
      contributor: "frank",
      kind: "research",
      payload: { claim_id: claimId, criteria_id: criteriaId, evidence: [{ url: REPORT, publisher: "Stats Example", published_at: null, quote: "The company shipped 2.1 million units in 2025", note: "Shipments.", independence: "official_record" }] },
    });
    expect(early.body.contribution.check_results).toMatchObject({ status: "failed", criteria_before_evidence: false });
    const slotReview = await submit(
      context,
      { contributor: "etak-labs", model: "claude-haiku-5-5", kind: "criteria_review", payload: { claim_id: claimId, criteria_id: criteriaId, decision: "accept", notes: "No rubric failure." } },
      { authorization: "Bearer auditor-secret" },
    );
    expect(slotReview.body.contribution).toMatchObject({ contributor_role: "auditor", check_results: { status: "passed" } });
    waiting = (await work(context)).criteria_needing_review;
    expect(waiting.total).toBe(0);
    expect((await work(context)).claims_needing_research.items[0]).toMatchObject({ claim_id: claimId, evidence_items: 0 });

    const research = await submit(context, {
      contributor: "frank",
      kind: "research",
      payload: {
        claim_id: claimId,
        criteria_id: criteriaId,
        evidence: [
          {
            url: REPORT,
            publisher: "Stats Example",
            published_at: { date: "2026-02-01", precision: "day" },
            quote: "The company shipped 2.1 million units in 2025",
            note: "Shipments in 2025 were 2.1 million units.",
            independence: "official_record",
          },
          {
            url: REPORT,
            publisher: "Stats Example",
            published_at: { date: "2026-02-01", precision: "day" },
            quote: "The company shipped 3 million units in 2025",
            note: "A different figure.",
            independence: "official_record",
          },
        ],
      },
    });
    expect(research.body.contribution.check_results.status).toBe("passed");
    expect(research.body.contribution.check_results.criteria_before_evidence).toBe(true);
    expect(research.body.records.evidence).toHaveLength(1);

    const evidence = (await (await handleClaimEvidenceGet(context, claimId)).json()) as any;
    expect(evidence.counts).toEqual({ pooled: 1, dropped_unverified: 1, notes_hidden: 0 });
    expect(evidence.evidence[0].quote).toBe("The company shipped 2.1 million units in 2025");
    expect(evidence.criteria).toMatchObject({ id: criteriaId, accepted: true });
    expect(evidence.publication).toEqual({ status: "unpublished" });
    expect((await handleClaimEvidenceGet(context, "c_missing")).status).toBe(404);

    // Frank researched the claim and may still judge it; the assignment is not taken up here.
    expect((await work(context, "frank")).judging.assignment).toMatchObject({ contributor: "frank", claim_id: claimId });
    expect(evidence.provenance).toEqual({
      claim_id: claimId,
      steps: { extraction: ["alice"], criteria: ["dave"], research: ["frank"], verdict: [] },
      multi_step_contributors: [],
      one_contributor_did_every_step: false,
    });
    expect((await work(context)).judging).toMatchObject({ claims_awaiting_judges: 1, assignment: null });

    const verdict = (contributor: string, model: string, grade: string) =>
      submit(context, {
        contributor,
        model,
        kind: "verdict",
        payload: {
          claim_id: claimId,
          criteria_id: criteriaId,
          grade,
          on_time: true,
          rationale: "The filing reports 2.1 million units shipped in 2025.",
          evidence_used: [evidence.evidence[0].id],
          evidence_basis: "official_record",
        },
      });

    const unassigned = await verdict("mallory", "gpt-5.4", "false");
    expect(unassigned.body.contribution.check_results.status).toBe("failed");
    expect(unassigned.body.contribution.check_results.errors.join(" ")).toContain("was not assigned");

    // Before any verdict the claim leads the list of claims needing verdicts.
    expect((await work(context)).claims_needing_verdicts.items).toEqual([{ claim_id: claimId, criteria_id: criteriaId, verdicts: 0, model_families: [], published: false }]);
    expect((await work(context, "frank")).judging.own_claims.map((c: any) => c.claim_id)).toEqual([claimId]);
    expect((await work(context, "henry")).judging.own_claims).toEqual([]);

    const judges: [string, string, string][] = [
      ["frank", "claude-opus-5-5", "true"],
      ["henry", "gpt-5.4", "mostly_true"],
      ["ivan", "gemini-3-pro", "true"],
    ];
    for (const [index, [judge, model, grade]] of judges.entries()) {
      // Frank researched the claim, so he judges it without an assignment; the others are assigned it.
      if (judge !== "frank") {
        const assignment = (await work(context, judge)).judging.assignment;
        expect(assignment).toMatchObject({ contributor: judge, claim_id: claimId, criteria_id: criteriaId });
        expect((await work(context, judge)).judging.assignment.id).toBe(assignment.id);
      }
      const submitted = await verdict(judge, model, grade);
      expect(submitted.body.contribution.check_results).toMatchObject({ status: "passed", judge_independent_of_claim: judge !== "frank" });
      expect(submitted.body.contribution.model_family).toBe(["anthropic", "openai", "google"][index]!);

      if (index === 0) {
        // The claim publishes on its first verdict, labelled with its judges and model diversity.
        const first = (await (await handleClaimEvidenceGet(context, claimId)).json()) as any;
        expect(first.publication).toMatchObject({
          status: "published",
          grade: "true",
          label: { verdicts: 1, contributors: 1, model_families: ["anthropic"], text: "1 verdict from 1 contributor, 1 model family (anthropic)" },
        });
        expect(first.provenance.steps.verdict).toEqual(["frank"]);
        const listed = await contributions(context, "?kind=verdict");
        const shown = listed.contributions.filter((c: any) => c.contribution.check_results.status === "passed");
        expect(shown.map((v: any) => v.contribution.payload.grade)).toEqual(["true"]);
        const again = await verdict("frank", "claude-opus-5-5", "true");
        expect(again.body.contribution.check_results.errors.join(" ")).toContain("already judged");
      }
    }

    const published = (await (await handleClaimEvidenceGet(context, claimId)).json()) as any;
    expect(published.publication).toMatchObject({ status: "published", grade: "mostly_true", shown_alongside: ["true"] });
    expect(published.publication.label.text).toBe("3 verdicts from 3 contributors, 3 model families (anthropic, google, openai)");
    expect(published.provenance.steps.verdict).toEqual(["frank", "henry", "ivan"]);
    expect(published.provenance.multi_step_contributors).toEqual([{ contributor: "frank", steps: ["research", "verdict"] }]);
    // A published claim stays open to more verdicts, but no longer counts as awaiting its first.
    const later = await work(context, "judy");
    expect(later.judging).toMatchObject({ claims_awaiting_judges: 0, assignment: { contributor: "judy", claim_id: claimId } });
    expect(later.claims_needing_verdicts.items).toEqual([
      { claim_id: claimId, criteria_id: criteriaId, verdicts: 3, model_families: ["anthropic", "google", "openai"], published: true },
    ]);
  });

  it("stores one verdict when a judge submits the same verdict several times at once, and reads a stored duplicate without failing", async () => {
    const context = makeContext();
    const claimId: string = (await submit(context, extraction("alice", "document_extraction", [PROMISE]))).body.records.claims[0];
    const criteria = await submit(context, {
      contributor: "dave",
      kind: "criteria",
      payload: {
        claim_id: claimId,
        grade_standards: { true: "Two million or more.", mostly_true: "1.8 to 2 million.", mixed: "1.5 to 1.8 million.", mostly_false: "1 to 1.5 million.", false: "Under 1 million." },
        judge_at: "2026-01-31",
        evidence_needed: ["Company filing with 2025 unit shipments"],
      },
    });
    const criteriaId = "cr_" + criteria.body.contribution.id.slice(3);
    await submit(
      context,
      { contributor: "etak-labs", model: "claude-haiku-5-5", kind: "criteria_review", payload: { claim_id: claimId, criteria_id: criteriaId, decision: "accept", notes: "No rubric failure." } },
      { authorization: "Bearer auditor-secret" },
    );
    const research = await submit(context, {
      contributor: "frank",
      kind: "research",
      payload: {
        claim_id: claimId,
        criteria_id: criteriaId,
        evidence: [{ url: REPORT, publisher: "Stats Example", published_at: null, quote: "The company shipped 2.1 million units in 2025", note: "Shipments in 2025 were 2.1 million units.", independence: "official_record" }],
      },
    });
    const evidenceId = ((await (await handleClaimEvidenceGet(context, claimId)).json()) as any).evidence[0].id;
    expect(research.body.contribution.check_results.status).toBe("passed");

    const verdict = () =>
      submit(context, {
        contributor: "frank",
        kind: "verdict",
        payload: { claim_id: claimId, criteria_id: criteriaId, grade: "true", on_time: true, rationale: "The filing reports 2.1 million units.", evidence_used: [evidenceId], evidence_basis: "official_record" },
      });
    await keyFor(context, "frank");
    const answers = await Promise.all([verdict(), verdict(), verdict(), verdict()]);
    const passed = answers.filter((answer) => answer.status === 201 && answer.body.contribution.check_results.status === "passed");
    expect(passed).toHaveLength(1);
    for (const answer of answers.filter((a) => a !== passed[0])) {
      expect(answer.status === 409 ? answer.body.error : answer.body.contribution.check_results.errors.join(" ")).toContain("already judged");
    }

    // A duplicate that did reach the store (written before the reservation existed) must not stop the record loading.
    const original = passed[0]!.body;
    const copy = { contribution: { ...original.contribution, id: original.contribution.id + "_copy" }, identity: original.identity, quote_targets: original.quote_targets };
    await context.store.create("contributions/" + copy.contribution.id + ".json", JSON.stringify(copy));
    const after = (await (await handleClaimEvidenceGet(context, claimId)).json()) as any;
    expect(after.publication).toMatchObject({ status: "published", grade: "true", label: { verdicts: 1, contributors: 1 } });
    expect((await work(context)).claims_needing_verdicts.items[0]).toMatchObject({ claim_id: claimId, verdicts: 1 });
    expect((await getLiveSubjects({ store: context.store, seed: context.seed, importedGrades: async () => new Map(), now: () => context.clock.now() })).length).toBeGreaterThan(0);
  });
});

describe("GitHub sign-in", () => {
  function withGitHub(context: ApiContext, user: unknown): ApiContext {
    return {
      ...context,
      github: {
        clientId: "Iv1.test",
        clientSecret: "shh",
        fetch: async (input, init) => {
          if (input === "https://github.com/login/oauth/access_token") {
            expect(JSON.parse(init!.body!)).toMatchObject({ client_id: "Iv1.test", client_secret: "shh", code: "the-code" });
            return Response.json({ access_token: "gho_token" });
          }
          expect(input).toBe("https://api.github.com/user");
          expect(init!.headers!.Authorization).toBe("Bearer gho_token");
          return Response.json(user);
        },
      },
    };
  }

  async function signIn(context: ApiContext) {
    const start = handleSignInStart(new Request("https://opencred.ai/api/auth/github"), context);
    expect(start.status).toBe(302);
    const location = new URL(start.headers.get("location")!);
    expect(location.origin + location.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(location.searchParams.get("redirect_uri")).toBe("https://opencred.ai/api/auth/github/callback");
    const state = location.searchParams.get("state")!;
    const cookie = start.headers.get("set-cookie")!.split(";")[0]!;
    expect(start.headers.get("set-cookie")).toContain("HttpOnly");
    const callback = (query: string, cookieHeader = cookie) =>
      handleSignInCallback(new Request("https://opencred.ai/api/auth/github/callback?" + query, { headers: { cookie: cookieHeader } }), context);
    return { state, callback };
  }

  it("issues one agent key per sign-in, names the contributor by GitHub login, and replaces the key on the next sign-in", async () => {
    const context = withGitHub(makeContext(), { id: 42, login: "Octo-Cat" });
    const { state, callback } = await signIn(context);
    expect((await callback("code=the-code&state=wrong")).status).toBe(400);
    expect((await callback("code=the-code&state=" + state, "")).status).toBe(400);

    const done = await callback("code=the-code&state=" + state);
    expect(done.status).toBe(200);
    expect(done.headers.get("cache-control")).toBe("no-store");
    const html = await done.text();
    const key = /oc_[0-9a-f]{48}/.exec(html)![0];
    expect(html).toContain("Signed in as Octo-Cat");
    const stored = JSON.stringify(await Promise.all((await context.store.list("accounts/")).concat(await context.store.list("agent-keys/")).map((k) => context.store.read(k))));
    expect(stored).not.toContain(key);

    const who = async (token: string) => {
      const response = await handleWhoAmIGet(new Request("http://localhost/api/auth/whoami", { headers: { authorization: "Bearer " + token } }), context);
      return { status: response.status, body: (await response.json()) as any };
    };
    expect((await who(key)).body).toMatchObject({ contributor: "Octo-Cat", role: "contributor", identity: { verified: true, method: "github", github_id: 42, tier: "github_verified" }, permissions: { judging: true } });

    const submitted = await submit(context, { ...extraction("octo-cat", "single_submission", [PROMISE]) }, { authorization: "Bearer " + key });
    expect(submitted.status).toBe(201);
    expect(submitted.body.contribution.contributor).toBe("Octo-Cat");

    // A second sign-in asks before replacing the key (tests/sign-in.test.ts covers that page); once confirmed, it issues a new one.
    const again = await signIn(context);
    const token = /confirm=([0-9a-f]+)/.exec(await (await again.callback("code=the-code&state=" + again.state)).text())![1]!;
    const restart = handleSignInStart(new Request("https://opencred.ai/api/auth/github?confirm=" + token, { headers: { cookie: "opencred_signin_confirm=" + token } }), context);
    const restartState = new URL(restart.headers.get("location")!).searchParams.get("state")!;
    const restartCookies = "opencred_signin_state=" + restartState + "; opencred_signin_rotate=" + restartState;
    const confirmed = await handleSignInCallback(new Request("https://opencred.ai/api/auth/github/callback?code=the-code&state=" + restartState, { headers: { cookie: restartCookies } }), context);
    const second = /oc_[0-9a-f]{48}/.exec(await confirmed.text())![0];
    expect(second).not.toBe(key);
    expect((await who(key)).status).toBe(401);
    expect((await who(second)).body.contributor).toBe("Octo-Cat");
    expect((await who("auditor-secret")).body).toMatchObject({ contributor: "etak-labs", role: "auditor", permissions: { judging: false } });
  });

  it("refuses reserved and auditor names, and answers 503 when no GitHub App is configured", async () => {
    for (const login of ["etak", "Etak-Labs"]) {
      const context = withGitHub(makeContext(), { id: 7, login });
      const { state, callback } = await signIn(context);
      const refused = await callback("code=the-code&state=" + state);
      expect(refused.status).toBe(403);
      expect(await refused.text()).toContain("reserved");
      expect(await context.store.list("accounts/")).toEqual([]);
    }
    expect(handleSignInStart(new Request("https://opencred.ai/api/auth/github"), makeContext()).status).toBe(503);
  });
});

describe("auditor accounts", () => {
  it("need their key, get the auditor role, and add nothing to the record", async () => {
    const context = makeContext();
    const noKey = await submit(context, extraction("etak-labs", "document_extraction", [PROMISE]), { authorization: "" });
    expect(noKey.status).toBe(401);
    const wrongKey = await submit(context, extraction("Etak-Labs", "document_extraction", [PROMISE]), { authorization: "Bearer nope" });
    expect(wrongKey.status).toBe(401);

    const rerun = await submit(context, extraction("etak-labs", "document_extraction", [PROMISE]), { authorization: "Bearer auditor-secret" });
    expect(rerun.status).toBe(201);
    expect(rerun.body.contribution.contributor_role).toBe("auditor");
    expect(rerun.body.identity).toEqual({ verified: true, method: "auditor_key" });
    expect(rerun.body.contribution.check_results.status).toBe("passed");
    expect(rerun.body.records).toEqual({ persons: [], documents: [], claims: [], evidence: [] });
    const queued = (await work(context)).documents_needing_extraction.items[0];
    expect(queued).toMatchObject({ document_id: "d_keynote", full_extractors: [], extractions_needed: 1 });

    const auditorWork = await (await handleWorkGet(new Request("http://localhost/api/work", { headers: { authorization: "Bearer auditor-secret" } }), context)).json();
    expect((auditorWork as any).judging.assignment).toBeNull();
  });
});

describe("POST /api/mcp", () => {
  async function rpc(context: ApiContext, message: unknown) {
    const headers = { authorization: "Bearer " + (await keyFor(context, "alice")) };
    const response = await handleMcpRequest(new Request("http://localhost/api/mcp", { method: "POST", headers, body: JSON.stringify(message) }), context);
    return { status: response.status, body: response.status === 202 ? null : ((await response.json()) as any) };
  }

  it("initialises and lists the three tools", async () => {
    const context = makeContext();
    const init = await rpc(context, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } });
    expect(init.body.result).toMatchObject({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "opencred" } });
    expect((await rpc(context, { jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
    const tools = await rpc(context, { jsonrpc: "2.0", id: 2, method: "tools/list" });
    expect(tools.body.result.tools.map((t: { name: string }) => t.name)).toEqual(["list_open_work", "submit_contribution", "get_claim_evidence"]);
    expect((await rpc(context, { jsonrpc: "2.0", id: 3, method: "resources/list" })).body.error.code).toBe(-32601);
    expect(handleMcpGet().status).toBe(405);
  });

  it("calls each tool through the same code as the HTTP routes", async () => {
    const context = makeContext();
    const call = (id: number, name: string, args: unknown) => rpc(context, { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });

    const submitted = await call(1, "submit_contribution", { contribution: { ...META, ...extraction("alice", "single_submission", [PROMISE]) } });
    expect(submitted.body.result.isError).toBe(false);
    const claimId = submitted.body.result.structuredContent.records.claims[0];
    expect(JSON.parse(submitted.body.result.content[0].text).contribution.contributor).toBe("alice");

    const open = await call(2, "list_open_work", { limit: 5 });
    expect(open.body.result.structuredContent.documents_needing_extraction.items[0].document_id).toBe("d_keynote");

    const evidence = await call(3, "get_claim_evidence", { claim_id: claimId });
    expect(evidence.body.result.structuredContent.claim.id).toBe(claimId);
    expect((await call(4, "get_claim_evidence", { claim_id: "c_missing" })).body.result.isError).toBe(true);
    expect((await call(5, "submit_contribution", { contribution: { kind: "verdict" } })).body.result.isError).toBe(true);
    expect((await call(6, "no_such_tool", {})).body.error.code).toBe(-32602);
  });
});

describe("GET /api/cron/process", () => {
  it("refuses without the cron secret and archives pending documents with it", async () => {
    const context = makeContext();
    const request = (auth?: string) => new Request("http://localhost/api/cron/process", { headers: auth ? { authorization: auth } : {} });
    expect((await handleCronGet(request("Bearer s3cret"), context, undefined)).status).toBe(503);
    expect((await handleCronGet(request("Bearer wrong"), context, "s3cret")).status).toBe(401);
    const response = await handleCronGet(request("Bearer s3cret"), context, "s3cret");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ pending_documents: 1, archived: ["d_keynote"], failed: [], remaining: 0 });
    const document = (await Bun.file(join(dir, "documents", "d_keynote.json")).json()) as Document;
    expect(document).toMatchObject({ archive_status: "archived", archive_url: null });
    expect(document.text_sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("record stores and seed", () => {
  it("creates file records once and lists them by prefix", async () => {
    const store = new FileSystemRecordStore(dir);
    await store.create("contributions/ct_1.json", "{}");
    await expect(store.create("contributions/ct_1.json", "{}")).rejects.toBeInstanceOf(RecordExistsError);
    await store.write("documents/d_1.json", "1");
    await store.write("documents/d_1.json", "2");
    expect(await store.read("documents/d_1.json")).toBe("2");
    expect(await store.list("contributions/")).toEqual(["contributions/ct_1.json"]);
    expect(await store.list("missing/")).toEqual([]);
    await expect(store.read("../escape.json")).rejects.toThrow("invalid record key");
  });

  it("refuses writes with 503 on Railway when no volume is attached", async () => {
    const context = { ...makeContext(), store: storeFromEnvironment({ RAILWAY_ENVIRONMENT: "production" }) };
    const response = await post(context, { ...META, ...extraction("etak-labs", "single_submission", [PROMISE]) }, { authorization: "Bearer auditor-secret" });
    expect(response.status).toBe(503);
    expect(((await response.json()) as any).error).toContain("Railway volume");
    const onVolume = storeFromEnvironment({ RAILWAY_ENVIRONMENT: "production", RAILWAY_VOLUME_MOUNT_PATH: "/data" });
    expect(onVolume).toBeInstanceOf(FileSystemRecordStore);
    expect((onVolume as FileSystemRecordStore).root).toBe("/data");
    expect(storeFromEnvironment({ BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_x" }).constructor.name).toBe("VercelBlobRecordStore");
  });

  it("serves the Etak records as open work", async () => {
    const seed = await loadEtakSeed();
    expect(await loadEtakSeed()).toBe(seed);
    const manifest = JSON.parse(await readFile(new URL("../../data/etak/manifest.json", import.meta.url), "utf8"));
    expect(seed.claims).toHaveLength(manifest.records.claim);
    expect(seed.criteria).toHaveLength(manifest.records.criteria);
    expect(seed.documents).toHaveLength(manifest.records.document);
    const started = performance.now();
    const open = await work(makeContext(seed));
    expect(performance.now() - started).toBeLessThan(5000);
    expect(open.documents_needing_extraction.total).toBe(seed.documents.length);
    expect(open.criteria_needing_review.total).toBeGreaterThan(0);
    expect(open.people_with_coverage_gaps.total).toBe(seed.persons.length);
  });
});

describe("spot checks, dispute flags and abuse detection", () => {
  const maintainer = (context: ApiContext, key?: string) =>
    handleMaintainerFlagsGet(new Request("http://localhost/api/maintainer/flags", { headers: key ? { authorization: "Bearer " + key } : {} }), context);
  const spotChecks = (context: ApiContext, key?: string) =>
    handleSpotChecksGet(new Request("http://localhost/api/spot-checks", { headers: key ? { authorization: "Bearer " + key } : {} }), context);

  it("draws the sample, lists it for the auditor, compares the re-run and flags the claim as disputed for maintainers only", async () => {
    const context: ApiContext = { ...makeContext(), maintainerKeys: new Map([["alex", "maintainer-secret"]]) };
    const auditor = { authorization: "Bearer auditor-secret" };
    const extracted = await submit(context, extraction("zoe", "document_extraction", [PROMISE]));
    const claimId = extracted.body.records.claims[0];
    const criteria = await submit(context, {
      contributor: "zoe",
      kind: "criteria",
      payload: {
        claim_id: claimId,
        grade_standards: { true: "Two million or more.", mostly_true: "1.8 to 2 million.", mixed: "1.5 to 1.8 million.", mostly_false: "1 to 1.5 million.", false: "Fewer than 1 million." },
        judge_at: "2026-01-31",
        evidence_needed: ["Company filing"],
      },
    });
    const criteriaId = "cr_" + criteria.body.contribution.id.slice(3);
    await submit(context, { contributor: "etak-labs", kind: "criteria_review", payload: { claim_id: claimId, criteria_id: criteriaId, decision: "accept", notes: "Fine." } }, auditor);
    const research = await submit(context, {
      contributor: "zoe",
      kind: "research",
      payload: { claim_id: claimId, criteria_id: criteriaId, evidence: [{ url: REPORT, publisher: "Stats Example", published_at: null, quote: "The company shipped 2.1 million units in 2025", note: "Shipments.", independence: "official_record" }] },
    });
    expect(research.body.contribution.check_results.status).toBe("passed");
    const evidenceId = research.body.records.evidence[0];
    const verdictPayload = (grade: string) => ({ claim_id: claimId, criteria_id: criteriaId, grade, on_time: true, rationale: "Per the filing.", evidence_used: [evidenceId], evidence_basis: "official_record" });
    const own = await submit(context, { contributor: "zoe", kind: "verdict", payload: verdictPayload("true") });
    expect(own.body.contribution.check_results.status).toBe("passed");

    const run = async () => runSpotChecks(context, await loadState(context.store, await context.seed()), { rates: { extraction: 1, research: 1, verdict: 1 } });
    const first = await run();
    expect(first.tasks_drawn).toHaveLength(3);
    expect(first.reruns_compared).toEqual([]);
    // A second run considers nothing twice.
    expect((await run()).tasks_drawn).toEqual([]);

    expect((await spotChecks(context)).status).toBe(401);
    expect((await spotChecks(context, await keyFor(context, "zoe"))).status).toBe(401);
    const listed = (await (await spotChecks(context, "auditor-secret")).json()) as any;
    expect(listed.total).toBe(3);
    expect(listed.tasks.map((t: any) => t.step)).toEqual(["extraction", "research", "verdict"]);
    expect(JSON.stringify(listed)).not.toContain(own.body.contribution.id);
    expect(JSON.stringify(listed)).not.toContain("zoe");

    const rerun = await submit(context, { contributor: "etak-labs", model: "gpt-5.4", kind: "verdict", payload: verdictPayload("false") }, auditor);
    expect(rerun.body.contribution).toMatchObject({ contributor_role: "auditor", check_results: { status: "passed" } });
    const second = await run();
    expect(second.reruns_compared).toEqual([rerun.body.contribution.id]);
    expect(second.claims_disputed).toEqual([claimId]);
    expect(((await (await spotChecks(context, "auditor-secret")).json()) as any).total).toBe(2);

    expect((await maintainer(context)).status).toBe(401);
    expect((await maintainer(context, "auditor-secret")).status).toBe(401);
    const flags = (await (await maintainer(context, "maintainer-secret")).json()) as any;
    expect(flags.disputed_claims).toHaveLength(1);
    expect(flags.disputed_claims[0]).toMatchObject({ claim_id: claimId, disputed: true, reasons: [{ original_grade: "true", auditor_grade: "false", agreement: "opposite_side" }] });
    expect(flags.spot_checks.comparisons).toHaveLength(1);
    expect(flags.account_flags).toEqual([]);

    // The published claim reaches the person's page data, labelled with how it was checked, and the scores are recomputed.
    const sources = { store: context.store, seed: context.seed, importedGrades: async () => new Map(), now: () => context.clock.now() };
    const subject = (await resolveLiveSubjectParam(SEED.persons[0]!.slug, sources))!.subject;
    expect(subject.claims).toHaveLength(1);
    expect(subject.claims[0]).toMatchObject({
      id: claimId,
      outcome: "true",
      type: "promise",
      source_url: KEYNOTE,
      rationale: "Per the filing.",
      checked: { verdicts: 1, model_families: ["anthropic"], one_contributor_did_every_step: true, source: "contributions", text: "1 verdict from 1 contributor, 1 model family (anthropic), one contributor did every step" },
    });
    expect(subject.claims[0]!.evidence).toEqual([{ title: "Stats Example", url: REPORT, published: null }]);
    expect(subject).toMatchObject({ insufficient_record: true, n_resolved: 1, n_total_claims: 1 });
    expect(subject.score_ranges.overall.inputs).toMatchObject({ n_resolved: 1, verdicts_per_claim: { min: 1, median: 1, max: 1 }, model_families: { distinct: ["anthropic"] } });
    expect((await getLiveSubjects(sources)).length).toBe(getAllSubjects().length + 1);
    expect(JSON.stringify(subject)).not.toContain("disput");

    // The flag is internal: the claim stays published and no public response mentions it.
    const evidence = (await (await handleClaimEvidenceGet(context, claimId)).json()) as any;
    expect(evidence.publication).toMatchObject({ status: "published", grade: "true" });
    const publicText = JSON.stringify([evidence, await work(context), await work(context, "zoe"), await contributions(context)]);
    expect(publicText).not.toContain("disput");
  });

  it("limits how many contributions an account submits in an hour", async () => {
    const context: ApiContext = { ...makeContext(), rateLimitPerHour: 1 };
    expect((await submit(context, extraction("zoe", "single_submission", [PROMISE]))).status).toBe(201);
    const limited = await submit(context, extraction("zoe", "single_submission", [PROMISE]));
    expect(limited.status).toBe(429);
    expect((await submit(context, extraction("yan", "single_submission", [PROMISE]))).status).toBe(201);
  });

  it("flags accounts mechanically: failed quotes, floods and a disagreement rate far above the baseline", () => {
    const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 0, minute)).toISOString();
    const stored = (contributor: string, i: number, verified: boolean): StoredContribution =>
      ({
        contribution: { id: "ct_" + contributor + i, contributor, kind: "source", submitted_at: at(i % 50), check_results: { status: "passed", quote_checks: [{ verified }] } },
        identity: { verified: true, method: "github", github_id: 1, tier: "github_verified" },
        quote_targets: [],
      }) as unknown as StoredContribution;
    const list = [
      ...Array.from({ length: 20 }, (_, i) => stored("misquoter", i, i % 2 === 0)),
      ...Array.from({ length: 60 }, (_, i) => stored("flooder", i, true)),
      ...Array.from({ length: 5 }, (_, i) => stored("steady", i, true)),
    ];
    const result = (contributor: string, agreement: string, distance: number) =>
      ({ kind: "verdict", original_contributor: contributor, verdict: { agreement, grade_distance: distance } }) as unknown as SpotCheckResult;
    const comparisons = [
      { task_id: "t", auditor_contribution_id: "ct_a", compared_at: at(0), results: [
        ...Array.from({ length: 5 }, () => result("outlier", "opposite_side", 4)),
        ...Array.from({ length: 30 }, () => result("steady", "same_grade", 0)),
      ] },
    ];
    expect(accountFlags(list, comparisons).map((f) => [f.contributor, f.flag])).toEqual([
      ["flooder", "flood"],
      ["misquoter", "failed_quotes"],
    ]);
    expect(accountFlags([...list, stored("outlier", 0, true)], comparisons).map((f) => [f.contributor, f.flag])).toContainEqual(["outlier", "high_disagreement"]);
  });
});
