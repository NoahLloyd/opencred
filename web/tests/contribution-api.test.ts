/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { modelFamilyOf, recomputePersonScores, type Claim, type Criteria, type Document, type Person, type SpotCheckResult, type Verdict } from "@opencred/core";
import { HostRateLimiter, PageArchiver, PageFetcher, type TransportRequest, type TransportResponse, type VerifierClock } from "@opencred/verifier";
import { GET as getSubjectRoute } from "../src/app/api/subjects/[slug]/route";
import { GET as getSubjectsRoute } from "../src/app/api/subjects/route";
import { auditorKeysFromEnvironment, issueAgentKey } from "../src/lib/contributions/auth";
import { getClaimContext } from "../src/lib/contributions/claim-context";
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
import { accountFlags, maintainerKeysFromEnvironment, runSpotChecks, trustedContributorsFromEnvironment } from "../src/lib/contributions/oversight";
import { getLiveSlimSubjects, getLiveSubjects, IMPORTED_RATIONALE_NOT_SHOWN, NOT_YET_COUNTED_NOTE, resolveLiveSubjectParam } from "../src/lib/live-subjects";
import { getAllSubjects, getSlimSubjects, type Subject } from "../src/lib/subjects";
import { IMPORTED_CONTRIBUTOR, IMPORTED_VERDICT_MODEL, loadEtakSeed, type SeedRecords } from "../src/lib/contributions/seed";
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
const SEED: SeedRecords = { persons: [ADA], documents: [PENDING_KEYNOTE], claims: [], criteria: [], verdicts: [] };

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

    // Until someone other than the author accepts the criteria, the claim is closed to evidence.
    const waiting = (await work(context)).criteria_needing_review.items[0];
    expect(waiting).toMatchObject({ criteria_id: criteriaId, reviews: { accept: 0, revise: 0, reject: 0 }, awaiting_reviewers: [], open_reviewer_slots: ["etak-labs"] });
    expect((await work(context)).criteria_reviewer_slots[0]).toMatchObject({ id: "etak-labs", kind: "automated", prompt: "agent/prompts/criteria_rubric_review.md", required: false });
    const early = await submit(context, {
      contributor: "frank",
      kind: "research",
      payload: { claim_id: claimId, criteria_id: criteriaId, evidence: [{ url: REPORT, publisher: "Stats Example", published_at: null, quote: "The company shipped 2.1 million units in 2025", note: "Shipments.", independence: "official_record" }] },
    });
    expect(early.body.contribution.check_results).toMatchObject({ status: "failed", criteria_before_evidence: false });

    // One accept from another contributor opens the claim to research: no reviewer slot is waited for.
    expect((await review("erin")).body.contribution.check_results.status).toBe("passed");
    expect((await work(context)).criteria_needing_review.total).toBe(0);
    expect((await work(context)).claims_needing_research.items[0]).toMatchObject({ claim_id: claimId, evidence_items: 0, verdicts: 0 });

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
    expect((await work(context)).claims_needing_verdicts.items).toEqual([{ claim_id: claimId, criteria_id: criteriaId, verdicts: 0, contributors: 0, model_families: [], published: false }]);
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
          label: { verdicts: 1, contributors: 1, model_families: ["anthropic"], text: "1 verdict from 1 contributor, 1 model family (anthropic), model name as declared by the contributor" },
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
    expect(published.publication).toMatchObject({ status: "published", grade: "true", shown_alongside: ["mostly_true"] });
    expect(published.publication.label.text).toBe("3 verdicts from 3 contributors, 3 model families (anthropic, google, openai), model names as declared by the contributors");
    expect(published.provenance.steps.verdict).toEqual(["frank", "henry", "ivan"]);
    expect(published.provenance.multi_step_contributors).toEqual([{ contributor: "frank", steps: ["research", "verdict"] }]);
    // A published claim stays open to more verdicts, but no longer counts as awaiting its first.
    const later = await work(context, "judy");
    expect(later.judging).toMatchObject({ claims_awaiting_judges: 0, assignment: { contributor: "judy", claim_id: claimId } });
    expect(later.claims_needing_verdicts.items).toEqual([
      { claim_id: claimId, criteria_id: criteriaId, verdicts: 3, contributors: 3, model_families: ["anthropic", "google", "openai"], published: true },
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
    expect((await getLiveSubjects({ store: context.store, seed: context.seed, now: () => context.clock.now() })).length).toBeGreaterThan(0);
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
    expect(rerun.body.records).toEqual({ persons: [], documents: [], claims: [], criteria: [], evidence: [] });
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

  it("initialises and lists the four tools", async () => {
    const context = makeContext();
    const init = await rpc(context, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } });
    expect(init.body.result).toMatchObject({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "opencred" } });
    expect((await rpc(context, { jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
    const tools = await rpc(context, { jsonrpc: "2.0", id: 2, method: "tools/list" });
    expect(tools.body.result.tools.map((t: { name: string }) => t.name)).toEqual(["list_open_work", "submit_contribution", "get_claim_evidence", "get_activity"]);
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
    expect(seed.verdicts).toHaveLength(manifest.records.verdict);
    const started = performance.now();
    const open = await work(makeContext(seed));
    expect(performance.now() - started).toBeLessThan(5000);
    // Etak Labs' imported work counts like any contributor's: its documents are extracted and its criteria accepted.
    expect(open.documents_needing_extraction.total).toBe(0);
    expect(open.criteria_needing_review.total).toBe(0);
    const withCriteria = new Set(seed.criteria.map((record) => record.claim_id));
    expect(open.claims_needing_criteria.total).toBe(seed.claims.filter((claim) => claim.claim_type !== "not_checkable" && !withCriteria.has(claim.id)).length);
    // Every claim with imported criteria is open to research, since opencred's own evidence pool starts empty.
    expect(open.claims_needing_research.total).toBe(seed.criteria.length);
    expect(open.claims_needing_verdicts.total).toBe(0);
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

    // The published claim reaches the person's page data, labelled with how it was checked. One account did every
    // step and gave its only verdict, so it is shown and not yet counted in the person's scores.
    const sources = { store: context.store, seed: context.seed, now: () => context.clock.now() };
    const subject = (await resolveLiveSubjectParam(SEED.persons[0]!.slug, sources))!.subject;
    expect(subject.claims).toHaveLength(1);
    expect(subject.claims[0]).toMatchObject({
      id: claimId,
      outcome: "true",
      type: "promise",
      source_url: KEYNOTE,
      rationale: "Per the filing.",
      checked: {
        verdicts: 1,
        model_families: ["anthropic"],
        one_contributor_did_every_step: true,
        source: "contributions",
        text: "1 verdict from 1 contributor, 1 model family (anthropic), model name as declared by the contributor, one contributor did every step" + NOT_YET_COUNTED_NOTE,
        counted_in_scores: false,
      },
    });
    expect(subject.claims[0]!.evidence).toEqual([{ title: "Stats Example", url: REPORT, published: null }]);
    expect(subject).toMatchObject({ insufficient_record: true, n_resolved: 0, n_total_claims: 1 });
    expect(subject.score_ranges.overall.inputs).toMatchObject({ n_resolved: 0, verdicts_per_claim: null, model_families: { distinct: [] } });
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

  it("lets trusted contributors submit without an hourly limit, and keeps it for everyone else", async () => {
    expect([...trustedContributorsFromEnvironment({ OPENCRED_TRUSTED_CONTRIBUTORS: " Zoe, @Yan ,," })]).toEqual(["zoe", "yan"]);
    expect(trustedContributorsFromEnvironment({}).size).toBe(0);
    const context: ApiContext = { ...makeContext(), rateLimitPerHour: 1, trustedContributors: trustedContributorsFromEnvironment({ OPENCRED_TRUSTED_CONTRIBUTORS: "ZOE" }) };
    for (let i = 0; i < 3; i++) expect((await submit(context, extraction("zoe", "single_submission", [PROMISE]))).status).toBe(201);
    expect((await submit(context, extraction("yan", "single_submission", [PROMISE]))).status).toBe(201);
    expect((await submit(context, extraction("yan", "single_submission", [PROMISE]))).status).toBe(429);
  });

  it("flags accounts mechanically: failed quotes, floods and a disagreement rate far above the baseline", () => {
    const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 0, minute)).toISOString();
    // Accounts are told apart by their GitHub id (accountOf), so each name here is its own account.
    const githubIds = new Map<string, number>();
    const stored = (contributor: string, i: number, verified: boolean, githubId?: number): StoredContribution =>
      ({
        contribution: { id: "ct_" + contributor + i, contributor, kind: "source", submitted_at: at(i % 50), check_results: { status: "passed", quote_checks: [{ verified }] } },
        identity: { verified: true, method: "github", github_id: githubId ?? githubIds.get(contributor) ?? githubIds.set(contributor, githubIds.size + 1).get(contributor), tier: "github_verified" },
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

    // One account under two logins is one account: its work is counted together and it is flagged once, under its latest name.
    const renamed = [...Array.from({ length: 30 }, (_, i) => stored("old-login", i, true, 77)), ...Array.from({ length: 30 }, (_, i) => stored("new-login", i, true, 77))];
    expect(accountFlags(renamed, [])).toEqual([{ account: "gh_77", contributor: "new-login", flag: "flood", detail: "60 submissions inside one hour" }]);
    const renamedResults = [
      { task_id: "t", auditor_contribution_id: "ct_b", compared_at: at(0), results: [
        ...Array.from({ length: 3 }, () => result("old-login", "opposite_side", 4)),
        ...Array.from({ length: 2 }, () => result("new-login", "opposite_side", 4)),
        ...Array.from({ length: 30 }, () => result("steady", "same_grade", 0)),
      ] },
    ];
    expect(accountFlags([stored("new-login", 0, true, 77), stored("old-login", 1, true, 77)], renamedResults).map((f) => [f.account, f.contributor, f.flag])).toEqual([
      ["gh_77", "old-login", "high_disagreement"],
    ]);
  });
});

const MARKETS = "we will open 14 new markets";
const STANDARDS = { true: "Two million or more.", mostly_true: "1.8 to 2 million.", mixed: "1.5 to 1.8 million.", mostly_false: "1 to 1.5 million.", false: "Fewer than 1 million." };
const SHIPPED = "The company shipped 2.1 million units in 2025";

function criteriaFor(context: ApiContext, contributor: string, claimId: string, supersedes?: string) {
  return submit(context, {
    contributor,
    kind: "criteria",
    payload: { claim_id: claimId, grade_standards: STANDARDS, judge_at: "2026-01-31", evidence_needed: ["Company filing"], ...(supersedes ? { supersedes_criteria_id: supersedes } : {}) },
  });
}

function reviewOf(context: ApiContext, contributor: string, claimId: string, criteriaId: string, decision: "accept" | "revise" | "reject", headers: Record<string, string> = {}) {
  return submit(context, { contributor, kind: "criteria_review", payload: { claim_id: claimId, criteria_id: criteriaId, decision, notes: "The bands leave 1.8 million in two grades." } }, headers);
}

function researchOn(context: ApiContext, contributor: string, claimId: string, criteriaId: string) {
  return submit(context, {
    contributor,
    kind: "research",
    payload: { claim_id: claimId, criteria_id: criteriaId, evidence: [{ url: REPORT, publisher: "Stats Example", published_at: null, quote: SHIPPED, note: "Shipments.", independence: "official_record" }] },
  });
}

function verdictOn(context: ApiContext, contributor: string, claimId: string, criteriaId: string, grade: string, evidenceId: string, model = META.model) {
  return submit(context, {
    contributor,
    model,
    kind: "verdict",
    payload: { claim_id: claimId, criteria_id: criteriaId, grade, on_time: null, rationale: "The filing (" + evidenceId + ") reports 2.1 million units shipped in 2025.", evidence_used: [evidenceId], evidence_basis: "official_record" },
  });
}

const ETAK_ORIGIN = { source: "etak" as const, source_id: null, source_url: null, imported_at: null };
const LETTER: Document = {
  id: "d_letter",
  url: "https://news.example/letter",
  title: "Letter",
  published_at: { date: "2024-03-01", precision: "day" },
  text_sha256: null,
  archive_url: null,
  archive_status: "pending",
  added_by: "Etak Labs",
  person_ids: ["s_ada"],
  extraction_complete: false,
  origin: ETAK_ORIGIN,
};

function importedClaim(name: string): Claim {
  return {
    id: "c_" + name,
    person_id: "s_ada",
    document_id: "d_letter",
    quote: "We will ship the " + name + " model in 2025",
    context: "",
    quote_check: { verified: false, checker_version: "not_checked", fuzzy_similarity: null },
    said_on: { date: "2024-03-01", precision: "day" },
    claim_type: "promise",
    proposition: "Ada Example's company would ship the " + name + " model in 2025.",
    due_date: { date: "2025", precision: "year" },
    stated_probability: null,
    hedging: null,
    topic: "shipments",
    intake_kind: "document_extraction",
    origin: ETAK_ORIGIN,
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
    summary: "True when the " + name + " model shipped in 2025.",
    origin: ETAK_ORIGIN,
  };
}

function importedVerdict(name: string, grade: Verdict["grade"]): Verdict {
  return { id: "v_" + name, claim_id: "c_" + name, criteria_id: "cr_" + name, grade, on_time: null, rationale: "E1 reports the shipment.", evidence_used: [], evidence_basis: "none", origin: ETAK_ORIGIN };
}

/** One imported document with a judged claim, a claim Etak could not judge yet, and a claim without criteria; and a document nobody extracted. */
const IMPORTED: SeedRecords = {
  persons: [ADA],
  documents: [LETTER, PENDING_KEYNOTE],
  claims: [importedClaim("judged"), importedClaim("notdue"), importedClaim("open")],
  criteria: [importedCriteria("judged"), importedCriteria("notdue")],
  verdicts: [importedVerdict("judged", "true"), importedVerdict("notdue", "not_yet_due")],
};

function withImportedLabel(subject: Subject): Subject {
  const checked = { verdicts: 1, model_families: [], one_contributor_did_every_step: true, source: "etak_import" as const, text: "1 verdict, imported from Etak Labs' pipeline" };
  return { ...subject, claims: subject.claims.map((claim) => ({ ...claim, checked })) };
}

describe("criteria review by peers", () => {
  it("accepts criteria on the first accept from another account and keeps them accepted", async () => {
    const context = makeContext();
    const claimId: string = (await submit(context, extraction("alice", "document_extraction", [PROMISE]))).body.records.claims[0];
    const criteriaId = "cr_" + (await criteriaFor(context, "dave", claimId)).body.contribution.id.slice(3);
    expect((await researchOn(context, "frank", claimId, criteriaId)).body.contribution.check_results).toMatchObject({ status: "failed", criteria_before_evidence: false });

    expect((await reviewOf(context, "erin", claimId, criteriaId, "accept")).body.contribution.check_results.status).toBe("passed");
    let open = await work(context);
    expect(open.criteria_needing_review.total).toBe(0);
    expect(open.claims_needing_criteria.total).toBe(0);
    expect(open.claims_needing_research.items).toEqual([{ claim_id: claimId, criteria_id: criteriaId, evidence_items: 0, verdicts: 0 }]);

    // Acceptance stands whatever is reviewed later, by a contributor or by the reviewer slot.
    expect((await reviewOf(context, "gina", claimId, criteriaId, "reject")).body.contribution.check_results.status).toBe("passed");
    expect((await reviewOf(context, "etak-labs", claimId, criteriaId, "revise", { authorization: "Bearer auditor-secret" })).body.contribution.check_results.status).toBe("passed");
    open = await work(context);
    expect(open.claims_needing_criteria.total).toBe(0);
    expect(open.claims_needing_research.items.map((c: any) => c.claim_id)).toEqual([claimId]);
    expect((await researchOn(context, "frank", claimId, criteriaId)).body.contribution.check_results).toMatchObject({ status: "passed", criteria_before_evidence: true });
  });

  it("sends a claim whose criteria were turned back to the criteria queue, with the review notes, until a new version is accepted", async () => {
    const context = makeContext();
    const [first, second]: string[] = (await submit(context, extraction("alice", "document_extraction", [PROMISE, MARKETS]))).body.records.claims;
    const v1 = "cr_" + (await criteriaFor(context, "dave", first!)).body.contribution.id.slice(3);
    expect((await work(context)).criteria_needing_review.items.map((c: any) => c.criteria_id)).toEqual([v1]);

    expect((await reviewOf(context, "erin", first!, v1, "revise")).body.contribution.check_results.status).toBe("passed");
    let open = await work(context);
    expect(open.criteria_needing_review.total).toBe(0);
    // The turned-back claim leads the queue, ahead of the claim nobody has written criteria for.
    expect(open.claims_needing_criteria.items).toEqual([
      { claim_id: first, person_id: "s_ada", proposition: expect.any(String), turned_back: { criteria_id: v1, reviews: { accept: 0, revise: 1, reject: 0 } } },
      { claim_id: second, person_id: "s_ada", proposition: expect.any(String) },
    ]);
    expect(open.claims_needing_research.total).toBe(0);
    const claimContext = (await getClaimContext(context, first!)).body as any;
    expect(claimContext.criteria_history[0]).toMatchObject({ id: v1, accepted: false, reviews: [{ reviewer: "erin", decision: "revise", notes: "The bands leave 1.8 million in two grades." }] });
    expect((await researchOn(context, "frank", first!, v1)).body.contribution.check_results.status).toBe("failed");

    const v2 = "cr_" + (await criteriaFor(context, "dave", first!, v1)).body.contribution.id.slice(3);
    open = await work(context);
    expect(open.claims_needing_criteria.items.map((c: any) => c.claim_id)).toEqual([second]);
    expect(open.criteria_needing_review.items).toEqual([
      { claim_id: first, criteria_id: v2, submitted_at: expect.any(String), reviews: { accept: 0, revise: 0, reject: 0 }, awaiting_reviewers: [], open_reviewer_slots: ["etak-labs"] },
    ]);
    await reviewOf(context, "erin", first!, v2, "accept");
    expect((await work(context)).claims_needing_research.items).toEqual([{ claim_id: first, criteria_id: v2, evidence_items: 0, verdicts: 0 }]);

    // The reviewer slot is optional, but when it turns criteria back before anyone accepts them, a later accept does not open the claim.
    const w1 = "cr_" + (await criteriaFor(context, "dave", second!)).body.contribution.id.slice(3);
    await reviewOf(context, "etak-labs", second!, w1, "revise", { authorization: "Bearer auditor-secret" });
    expect((await reviewOf(context, "erin", second!, w1, "accept")).body.contribution.check_results.status).toBe("passed");
    open = await work(context);
    expect(open.claims_needing_criteria.items).toEqual([
      { claim_id: second, person_id: "s_ada", proposition: expect.any(String), turned_back: { criteria_id: w1, reviews: { accept: 1, revise: 1, reject: 0 } } },
    ]);
    expect((await researchOn(context, "frank", second!, w1)).body.contribution.check_results).toMatchObject({ status: "failed", criteria_before_evidence: false });
  });
});

describe("Etak Labs' imported work", () => {
  it("counts an imported extraction, criteria and verdict as a contributor's, and lets volunteers' verdicts join the panel", async () => {
    const context = makeContext(IMPORTED);
    let open = await work(context);
    // The imported document is already extracted; only the document nobody extracted is queued.
    expect(open.documents_needing_extraction.items.map((d: any) => d.document_id)).toEqual(["d_keynote"]);
    expect(open.claims_needing_criteria.items).toEqual([{ claim_id: "c_open", person_id: "s_ada", proposition: expect.any(String) }]);
    expect(open.criteria_needing_review.total).toBe(0);
    // Both claims with imported criteria are open to research, the one without a verdict first.
    expect(open.claims_needing_research.items).toEqual([
      { claim_id: "c_notdue", criteria_id: "cr_notdue", evidence_items: 0, verdicts: 0 },
      { claim_id: "c_judged", criteria_id: "cr_judged", evidence_items: 0, verdicts: 1 },
    ]);
    expect(open.claims_needing_verdicts.total).toBe(0);

    // The imported verdict publishes the claim on its own; its model is not recorded, so it matches no family.
    expect(modelFamilyOf(IMPORTED_VERDICT_MODEL)).toBeNull();
    const imported = (await (await handleClaimEvidenceGet(context, "c_judged")).json()) as any;
    expect(imported.publication).toMatchObject({
      status: "published",
      grade: "true",
      label: { verdicts: 1, contributors: 1, model_families: [], verdicts_without_known_family: 1, text: "1 verdict from 1 contributor, model not recorded" },
    });
    expect(imported.provenance).toMatchObject({
      steps: { extraction: [IMPORTED_CONTRIBUTOR], criteria: [IMPORTED_CONTRIBUTOR], research: [], verdict: [IMPORTED_CONTRIBUTOR] },
      one_contributor_did_every_step: false,
    });
    // An imported not_yet_due is not a verdict on the panel: the claim waits for its first one.
    const notDue = (await (await handleClaimEvidenceGet(context, "c_notdue")).json()) as any;
    expect(notDue.publication).toEqual({ status: "unpublished" });
    expect(notDue.provenance.steps).toEqual({ extraction: [IMPORTED_CONTRIBUTOR], criteria: [IMPORTED_CONTRIBUTOR], research: [], verdict: [] });

    // Etak Labs wrote the imported criteria, so its account cannot review them.
    const ownReview = await reviewOf(context, "etak-labs", "c_judged", "cr_judged", "accept", { authorization: "Bearer auditor-secret" });
    expect(ownReview.body.contribution.check_results.errors.join(" ")).toContain("cannot review");

    // Imported criteria are accepted, so research passes straight away and the claim can take more verdicts.
    const research = await researchOn(context, "frank", "c_judged", "cr_judged");
    expect(research.body.contribution.check_results).toMatchObject({ status: "passed", criteria_before_evidence: true });
    const evidenceId: string = research.body.records.evidence[0];
    open = await work(context);
    expect(open.claims_needing_research.items.map((c: any) => c.claim_id)).toEqual(["c_notdue"]);
    expect(open.claims_needing_verdicts.items).toEqual([{ claim_id: "c_judged", criteria_id: "cr_judged", verdicts: 1, contributors: 1, model_families: [], published: true }]);
    expect(open.judging.claims_awaiting_judges).toBe(0);

    expect((await work(context, "henry")).judging.assignment).toMatchObject({ contributor: "henry", claim_id: "c_judged", criteria_id: "cr_judged" });
    const verdict = await verdictOn(context, "henry", "c_judged", "cr_judged", "mostly_true", evidenceId, "gpt-5.4");
    expect(verdict.body.contribution.check_results.status).toBe("passed");
    const joined = (await (await handleClaimEvidenceGet(context, "c_judged")).json()) as any;
    expect(joined.publication).toMatchObject({ status: "published", grade: "mostly_true", shown_alongside: ["true"] });
    expect(joined.publication.label.text).toBe("2 verdicts from 2 contributors, 1 model family (openai), model name as declared by the contributor");
    expect(joined.provenance.steps).toEqual({ extraction: [IMPORTED_CONTRIBUTOR], criteria: [IMPORTED_CONTRIBUTOR], research: ["frank"], verdict: [IMPORTED_CONTRIBUTOR, "henry"] });

    // Only stored contributions are drawn for spot checks: the imported records never are.
    const run = await runSpotChecks(context, await loadState(context.store, await context.seed()), { rates: { extraction: 1, research: 1, verdict: 1 } });
    expect(run.tasks_drawn.sort()).toEqual(["research:c_judged:cr_judged", "verdict:c_judged:cr_judged"]);
    const tasks = (await (await handleSpotChecksGet(new Request("http://localhost/api/spot-checks", { headers: { authorization: "Bearer auditor-secret" } }), context)).json()) as any;
    expect(tasks.total).toBe(2);

    // The panel's grade is what the person's page shows and what their scores count.
    const sources = { store: context.store, seed: context.seed, now: () => context.clock.now() };
    const subject = (await resolveLiveSubjectParam("ada-example", sources))!.subject;
    expect(subject.claims).toHaveLength(1);
    expect(subject.claims[0]).toMatchObject({
      id: "c_judged",
      outcome: "mostly_true",
      rationale: "The filing (E1) reports 2.1 million units shipped in 2025.",
      resolution_criteria: "True when the judged model shipped in 2025.",
      disagreement_note: "Other verdicts: true",
      quote_verified: false,
      checked: {
        verdicts: 2,
        model_families: ["openai"],
        one_contributor_did_every_step: false,
        source: "contributions",
        text: "2 verdicts from 2 contributors, 1 model family (openai), model name as declared by the contributor, including 1 verdict imported from Etak Labs' pipeline",
      },
    });
    expect(subject.claims[0]!.evidence).toEqual([{ title: "Stats Example", url: REPORT, published: null }]);
    expect(subject).toMatchObject({ n_resolved: 1, n_total_claims: 1 });
    expect(subject.score_ranges.overall.inputs).toMatchObject({ n_resolved: 1, verdicts_per_claim: { min: 2, median: 2, max: 2 }, model_families: { distinct: ["openai"] } });
  });

  it("lists work of equal priority in a random order on every request, keeping the priority order", async () => {
    const names = ["a", "b", "c", "d", "e", "f"];
    const seed: SeedRecords = { ...IMPORTED, claims: [...names.map(importedClaim), importedClaim("judged"), importedClaim("notdue")] };
    const base = makeContext(seed);
    const ask = async (randomIndex: (n: number) => number, query = "") =>
      (await (await handleWorkGet(new Request("http://localhost/api/work" + query), { ...base, randomIndex })).json()) as any;
    const ids = (open: any) => open.claims_needing_criteria.items.map((c: any) => c.claim_id);
    const inOrder = names.map((name) => "c_" + name);

    // randomIndex(n) = n - 1 leaves the order as stored; randomIndex(n) = 0 moves every item.
    const stored = await ask((n) => n - 1);
    const moved = await ask(() => 0);
    expect(ids(stored)).toEqual(inOrder);
    expect(ids(moved)).toEqual(["c_b", "c_c", "c_d", "c_e", "c_f", "c_a"]);
    expect(ids(await ask(() => 0))).toEqual(ids(moved));
    // Two contributors asking for the first two items are not handed the same two.
    expect(ids(await ask((n) => n - 1, "?limit=2"))).toEqual(["c_a", "c_b"]);
    expect(ids(await ask(() => 0, "?limit=2"))).toEqual(["c_b", "c_c"]);
    expect((await ask(() => 0, "?limit=2")).claims_needing_criteria.total).toBe(6);
    // The priority order holds whatever the draw: the claim nobody has judged comes before the judged one.
    for (const open of [stored, moved]) expect(open.claims_needing_research.items.map((c: any) => [c.claim_id, c.verdicts])).toEqual([["c_notdue", 0], ["c_judged", 1]]);
  });

  it("returns the static import unchanged from the subjects API while the contribution store is empty", async () => {
    const seed = await loadEtakSeed();
    const sources = { store: new FileSystemRecordStore(dir), seed: async () => seed, now: () => new Date("2026-12-04T00:00:00.000Z") };
    const expected = getAllSubjects().map(withImportedLabel);
    expect(expected.length).toBeGreaterThan(0);
    expect(await getLiveSubjects(sources)).toEqual(expected);
    // The list gains linkedin_slug and is otherwise the static list.
    expect(await getLiveSlimSubjects(sources)).toEqual(getSlimSubjects().map((slim, index) => ({ ...slim, linkedin_slug: expected[index]!.linkedin_slug })));
    expect((await getLiveSlimSubjects(sources)).some((slim) => typeof slim.linkedin_slug === "string")).toBe(true);

    // The routes, reading an empty store.
    const previous = process.env.OPENCRED_DATA_DIR;
    process.env.OPENCRED_DATA_DIR = dir;
    try {
      const list = (await (await getSubjectsRoute()).json()) as any;
      expect(list.subjects).toEqual(
        getSlimSubjects().map((slim, index) => ({
          ...slim,
          linkedin_slug: expected[index]!.linkedin_slug,
          url: "https://opencred.ai/" + slim.slug,
          api_url: "https://opencred.ai/api/subjects/" + slim.slug,
          og_url: "https://opencred.ai/api/og/" + slim.slug,
        })),
      );
      for (const subject of expected) {
        const response = await getSubjectRoute(new Request("http://localhost/api/subjects/" + subject.slug), { params: Promise.resolve({ slug: subject.slug }) });
        expect(await response.json()).toEqual({ license: "CC BY 4.0", url: "https://opencred.ai/" + subject.slug, og_url: "https://opencred.ai/api/og/" + subject.slug, ...subject });
      }
    } finally {
      if (previous === undefined) delete process.env.OPENCRED_DATA_DIR;
      else process.env.OPENCRED_DATA_DIR = previous;
    }
  });

  it("uses the panel's grade on the person's page and in their scores once a volunteer's verdict joins an imported claim", async () => {
    const seed = await loadEtakSeed();
    const context = makeContext(seed);
    const sources = { store: context.store, seed: context.seed, now: () => context.clock.now() };
    const before = getAllSubjects()[0]!;
    const importedGrade = new Map(seed.verdicts.map((verdict) => [verdict.claim_id, verdict.grade]));
    const criteriaOf = new Map(seed.criteria.map((record) => [record.claim_id, record]));
    const [lowered, abstained] = before.claims.filter((claim) => claim.outcome === "true" && importedGrade.get(claim.id) === "true");
    const hidden = seed.claims.find((claim) => claim.person_id === before.id && importedGrade.get(claim.id) === "true" && !before.claims.some((shown) => shown.id === claim.id))!;
    expect(lowered && abstained && hidden).toBeTruthy();

    /** frank researches the claim and gives one verdict on it; a researcher may judge without an assignment. */
    const judge = async (claimId: string, grade: string) => {
      const criteriaId = criteriaOf.get(claimId)!.id;
      const research = await researchOn(context, "frank", claimId, criteriaId);
      expect(research.body.contribution.check_results).toMatchObject({ status: "passed", criteria_before_evidence: true });
      const verdict = await verdictOn(context, "frank", claimId, criteriaId, grade, research.body.records.evidence[0]);
      expect(verdict.body.contribution.check_results.status).toBe("passed");
    };
    const subjectNow = async () => (await resolveLiveSubjectParam(before.slug, sources))!.subject;
    const label = "2 verdicts from 2 contributors, 1 model family (anthropic), model name as declared by the contributor, including 1 verdict imported from Etak Labs' pipeline";

    // A verdict one grade below Etak's: the panel publishes the grade nearer mixed, and the score follows.
    await judge(lowered!.id, "mostly_true");
    let after = await subjectNow();
    expect(after.claims.map((claim) => claim.id)).toEqual(before.claims.map((claim) => claim.id));
    const changed = after.claims.find((claim) => claim.id === lowered!.id)!;
    expect(changed).toMatchObject({
      outcome: "mostly_true",
      quote: lowered!.quote,
      resolution_criteria: lowered!.resolution_criteria,
      rationale: "The filing (E1) reports 2.1 million units shipped in 2025.",
      judges_disagree: true,
      disagreement_note: "Other verdicts: true",
      checked: { verdicts: 2, model_families: ["anthropic"], one_contributor_did_every_step: false, source: "contributions", text: label },
    });
    expect(changed.evidence).toEqual([{ title: "Stats Example", url: REPORT, published: null }]);
    // Every other claim of the person, and every other person, is as the static import has it.
    expect(after.claims.filter((claim) => claim.id !== lowered!.id)).toEqual(withImportedLabel(before).claims.filter((claim) => claim.id !== lowered!.id));
    expect((await getLiveSubjects(sources)).filter((subject) => subject.id !== before.id)).toEqual(getAllSubjects().slice(1).map(withImportedLabel));
    expect(after).toMatchObject({ n_resolved: before.n_resolved, n_total_claims: before.n_total_claims });
    expect(after.score).toBeLessThan(before.score);
    expect(after.score_ranges.overall.inputs.verdicts_per_claim).toMatchObject({ min: 1, max: 2 });
    const lowerScore = after.score;

    // An abstention beside Etak's verdict: the grade stays Etak's, so its rationale and sources stay, with opencred's pool after them.
    await judge(abstained!.id, "unresolvable");
    after = await subjectNow();
    const kept = after.claims.find((claim) => claim.id === abstained!.id)!;
    expect(kept).toMatchObject({ outcome: "true", rationale: abstained!.rationale, judges_disagree: true, checked: { verdicts: 2, source: "contributions", text: label } });
    expect(kept.disagreement_note).toContain("insufficient");
    expect(kept.evidence.slice(0, abstained!.evidence.length)).toEqual(abstained!.evidence);
    expect(after.score).toBe(lowerScore);

    // An imported claim the static import does not show is added once a volunteer's verdict joins it.
    await judge(hidden.id, "true");
    after = await subjectNow();
    expect(after.claims.map((claim) => claim.id)).toEqual([hidden.id, ...before.claims.map((claim) => claim.id)]);
    expect(after.claims[0]).toMatchObject({
      outcome: "true",
      quote: hidden.quote,
      resolution_criteria: criteriaOf.get(hidden.id)!.summary,
      rationale: "The filing (E1) reports 2.1 million units shipped in 2025.",
      judges_disagree: false,
      quote_verified: false,
      checked: { verdicts: 2, source: "contributions", text: label },
    });
    expect(after).toMatchObject({ n_resolved: before.n_resolved, n_total_claims: before.n_total_claims });
  });

  it("does not print Etak Labs' rationale beside opencred's evidence pool when the grade rests on the imported verdict alone", async () => {
    const context = makeContext(IMPORTED);
    const research = await researchOn(context, "frank", "c_judged", "cr_judged");
    const verdict = await verdictOn(context, "frank", "c_judged", "cr_judged", "unresolvable", research.body.records.evidence[0]);
    expect(verdict.body.contribution.check_results.status).toBe("passed");
    const subject = (await resolveLiveSubjectParam("ada-example", { store: context.store, seed: context.seed, now: () => context.clock.now() }))!.subject;
    // The imported rationale numbers Etak's own sources (E1, …), which would point at the wrong items of the pool.
    expect(subject.claims[0]).toMatchObject({ id: "c_judged", outcome: "true", rationale: IMPORTED_RATIONALE_NOT_SHOWN, judges_disagree: true });
    expect(subject.claims[0]!.rationale).not.toMatch(/\bE\d+\b/);
    expect(subject.claims[0]!.disagreement_note).toContain("insufficient");
    expect(subject.claims[0]!.evidence).toEqual([{ title: "Stats Example", url: REPORT, published: null }]);
    expect(subject.claims[0]!.checked).toMatchObject({ verdicts: 2, text: "2 verdicts from 2 contributors, 1 model family (anthropic), model name as declared by the contributor, including 1 verdict imported from Etak Labs' pipeline" });
  });
});

describe("server-configured keys", () => {
  it("splits each name=key pair at the first equals sign, so a key may contain one", async () => {
    const auditors = auditorKeysFromEnvironment({ OPENCRED_AUDITOR_KEYS: " Etak-Labs = c2VjcmV0a2V5== , other=a=b=c, =nokey, noname=, plain" });
    expect([...auditors]).toEqual([["etak-labs", "c2VjcmV0a2V5=="], ["other", "a=b=c"]]);
    expect([...maintainerKeysFromEnvironment({ OPENCRED_MAINTAINER_KEYS: "Alex=bWFpbnRhaW5lcg==" })]).toEqual([["alex", "bWFpbnRhaW5lcg=="]]);
    expect(auditorKeysFromEnvironment({}).size).toBe(0);

    const context: ApiContext = { ...makeContext(), auditorKeys: auditors, maintainerKeys: maintainerKeysFromEnvironment({ OPENCRED_MAINTAINER_KEYS: "Alex=bWFpbnRhaW5lcg==" }) };
    const rerun = await submit(context, extraction("etak-labs", "document_extraction", [PROMISE]), { authorization: "Bearer c2VjcmV0a2V5==" });
    expect(rerun.body.contribution.contributor_role).toBe("auditor");
    expect((await submit(context, extraction("etak-labs", "document_extraction", [PROMISE]), { authorization: "Bearer c2VjcmV0a2V5" })).status).toBe(401);
    const flags = await handleMaintainerFlagsGet(new Request("http://localhost/api/maintainer/flags", { headers: { authorization: "Bearer bWFpbnRhaW5lcg==" } }), context);
    expect(flags.status).toBe(200);
  });
});
