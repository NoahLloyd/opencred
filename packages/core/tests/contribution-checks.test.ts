import { describe, expect, it } from "bun:test";
import {
  checkCriteriaBeforeEvidence,
  checkJudgeIndependence,
  isCriteriaAcceptedAt,
  claimProvenance,
  criteriaAcceptedTime,
  criteriaSlotDecisions,
  criteriaReviewerSlotFor,
  CRITERIA_REVIEWER_SLOTS,
  validateClaim,
  validateContribution,
  validateCriteria,
  type Claim,
  type Contribution,
  type Criteria,
  type CriteriaReview,
  type ResearchContribution,
  type VerdictContribution,
} from "../src/index.js";

const base = {
  model: "claude-opus-4-6",
  harness: { name: "claude-code", version: "2.0.0" },
  method_version: "mv_0123456789abcdef",
  check_results: { status: "skipped" as const },
};

/** A review from the Etak Labs reviewer slot. */
function review(id: string, decision: CriteriaReview["decision"], at: string): CriteriaReview {
  return { id, reviewer: "etak-labs", reviewer_slot: "etak-labs", decision, notes: "", submitted_at: at };
}

/** A review from another contributor. */
function peerReview(id: string, decision: CriteriaReview["decision"], at: string, reviewer = "reviewer-1"): CriteriaReview {
  return { id, reviewer, decision, notes: "", submitted_at: at };
}

function criteria(id: string, at: string, reviews: CriteriaReview[], extra: Partial<Criteria> = {}): Criteria {
  return {
    id,
    claim_id: "c_1",
    grade_standards: { true: "t", mostly_true: "mt", mixed: "m", mostly_false: "mf", false: "f" },
    judge_at: "2026-06-30",
    evidence_needed: ["A dated report of deliveries"],
    submitted_at: at,
    reviews,
    ...extra,
  };
}

function research(at: string, criteriaId = "cr_1", contributor = "researcher-1", id = "ct_r1"): ResearchContribution {
  return {
    ...base,
    id,
    contributor,
    submitted_at: at,
    kind: "research",
    payload: {
      claim_id: "c_1",
      criteria_id: criteriaId,
      evidence: [
        {
          url: "https://example.com/a",
          publisher: "Example",
          published_at: null,
          quote: "Acme shipped 1,808,581 units.",
          note: "Shipments fell short of two million.",
          independence: "independent",
        },
      ],
    },
  };
}

function verdict(contributor: string): VerdictContribution {
  return {
    ...base,
    id: "ct_v1",
    contributor,
    submitted_at: "2026-12-03T12:00:00Z",
    kind: "verdict",
    payload: {
      claim_id: "c_1",
      criteria_id: "cr_1",
      grade: "mostly_false",
      on_time: false,
      rationale: "Delivered 1.8 million of the promised two million.",
      evidence_used: ["e_1"],
      evidence_basis: "independent",
    },
  };
}

function extraction(contributor: string, documentId: string, id: string): Contribution {
  return {
    ...base,
    id,
    contributor,
    submitted_at: "2026-12-01T00:00:00Z",
    kind: "extraction",
    payload: { person_id: "s_1", document_id: documentId, intake_kind: "document_extraction", claims: [] },
  };
}

const claim: Claim = {
  id: "c_1",
  person_id: "s_1",
  document_id: "d_1",
  quote: "We will ship two million units in 2025.",
  context: "We will ship two million units in 2025.",
  quote_check: { verified: true, checker_version: "qc-1.0.0", fuzzy_similarity: 1 },
  said_on: null,
  claim_type: "promise",
  proposition: "Acme will ship two million units in 2025.",
  due_date: { date: "2025", precision: "year" },
  stated_probability: null,
  hedging: null,
  topic: "Shipments",
  intake_kind: "document_extraction",
};

const accepted = criteria("cr_1", "2026-12-01T00:00:00Z", [review("rv_1", "accept", "2026-12-01T06:00:00Z")]);

describe("fixtures", () => {
  it("are valid records", () => {
    expect(validateCriteria(accepted).valid).toBe(true);
    expect(validateClaim(claim).valid).toBe(true);
    expect(validateContribution(research("2026-12-02T00:00:00Z")).valid).toBe(true);
    expect(validateContribution(verdict("judge-1")).valid).toBe(true);
    expect(validateContribution(extraction("x", "d_1", "ct_x")).valid).toBe(true);
  });
});

describe("isCriteriaAcceptedAt", () => {
  it("needs accepting reviews dated after the criteria and before the moment asked about", () => {
    expect(isCriteriaAcceptedAt(accepted, "2026-12-01T06:00:01Z")).toBe(true);
    expect(isCriteriaAcceptedAt(accepted, "2026-12-01T06:00:00Z")).toBe(false);
    expect(isCriteriaAcceptedAt(criteria("cr_x", "2026-12-01T00:00:00Z", [review("rv", "accept", "2026-11-30T00:00:00Z")]), "2026-12-02T00:00:00Z")).toBe(false);
    expect(isCriteriaAcceptedAt(criteria("cr_x", "2026-12-01T00:00:00Z", []), "2026-12-02T00:00:00Z")).toBe(false);
  });

  it("is decided by the first accepting review from anyone; the optional slot's accept counts like any other", () => {
    const peerOnly = criteria("cr_x", "2026-12-01T00:00:00Z", [peerReview("rv_1", "accept", "2026-12-01T01:00:00Z"), peerReview("rv_2", "accept", "2026-12-01T02:00:00Z")]);
    expect(isCriteriaAcceptedAt(peerOnly, "2026-12-01T01:00:00Z")).toBe(false);
    expect(isCriteriaAcceptedAt(peerOnly, "2026-12-01T01:00:01Z")).toBe(true);
    expect(criteriaAcceptedTime(peerOnly)).toBe(Date.parse("2026-12-01T01:00:00Z"));
    expect(isCriteriaAcceptedAt(accepted, "2026-12-02T00:00:00Z")).toBe(true);
    expect(CRITERIA_REVIEWER_SLOTS.map((slot) => [slot.id, slot.required])).toEqual([["etak-labs", false]]);
    // A contributor's revise or reject does not stop a later accept from another reviewer.
    const peerSplit = criteria("cr_x", "2026-12-01T00:00:00Z", [peerReview("rv_1", "revise", "2026-12-01T01:00:00Z"), peerReview("rv_2", "accept", "2026-12-01T02:00:00Z", "reviewer-2")]);
    expect(isCriteriaAcceptedAt(peerSplit, "2026-12-01T01:30:00Z")).toBe(false);
    expect(isCriteriaAcceptedAt(peerSplit, "2026-12-02T00:00:00Z")).toBe(true);
  });

  it("stays accepted whatever is reviewed afterwards", () => {
    const peerObjects = criteria("cr_x", "2026-12-01T00:00:00Z", [peerReview("rv_1", "accept", "2026-12-01T01:00:00Z"), peerReview("rv_2", "reject", "2026-12-01T02:00:00Z", "reviewer-2")]);
    expect(isCriteriaAcceptedAt(peerObjects, "2026-12-02T00:00:00Z")).toBe(true);
    const slotObjects = criteria("cr_x", "2026-12-01T00:00:00Z", [peerReview("rv_1", "accept", "2026-12-01T01:00:00Z"), review("rv_2", "reject", "2026-12-01T02:00:00Z")]);
    expect(isCriteriaAcceptedAt(slotObjects, "2026-12-01T01:30:00Z")).toBe(true);
    expect(isCriteriaAcceptedAt(slotObjects, "2026-12-02T00:00:00Z")).toBe(true);
    expect(criteriaAcceptedTime(slotObjects)).toBe(Date.parse("2026-12-01T01:00:00Z"));
  });

  it("is refused when a reviewer slot turned the criteria back before any accept", () => {
    const turnedBack = criteria("cr_x", "2026-12-01T00:00:00Z", [review("rv_1", "reject", "2026-12-01T01:00:00Z")]);
    expect(isCriteriaAcceptedAt(turnedBack, "2026-12-02T00:00:00Z")).toBe(false);
    const thenAccepted = criteria("cr_x", "2026-12-01T00:00:00Z", [review("rv_1", "revise", "2026-12-01T01:00:00Z"), peerReview("rv_2", "accept", "2026-12-01T03:00:00Z")]);
    expect(isCriteriaAcceptedAt(thenAccepted, "2026-12-02T00:00:00Z")).toBe(false);
    expect(criteriaAcceptedTime(thenAccepted)).toBeNull();
    expect(criteriaSlotDecisions(thenAccepted, "2026-12-02T00:00:00Z").map((d) => [d.slot.id, d.decision])).toEqual([["etak-labs", "revise"]]);
    // A review marked with a slot that is not in force is an ordinary review.
    expect(isCriteriaAcceptedAt(thenAccepted, "2026-12-02T00:00:00Z", [])).toBe(true);
  });

  it("counts imported criteria as accepted from their submission, whatever is reviewed afterwards", () => {
    const origin = { source: "etak" as const, source_id: "c_1", source_url: null, imported_at: null };
    const imported = criteria("cr_x", "2026-11-04T00:00:00Z", [], { origin });
    expect(validateCriteria(imported).valid).toBe(true);
    expect(isCriteriaAcceptedAt(imported, "2026-11-04T00:00:00Z")).toBe(false);
    expect(isCriteriaAcceptedAt(imported, "2026-11-04T00:00:01Z")).toBe(true);
    const objected = { ...imported, reviews: [peerReview("rv_1", "reject", "2026-12-01T01:00:00Z"), review("rv_2", "reject", "2026-12-01T02:00:00Z")] };
    expect(isCriteriaAcceptedAt(objected, "2026-12-02T00:00:00Z")).toBe(true);
    expect(checkCriteriaBeforeEvidence(research("2026-12-02T00:00:00Z", "cr_x"), [imported])).toEqual({ passed: true, reason: null });
  });

  it("takes any list of reviewer slots: a required slot must accept too, and acceptance dates from its accept", () => {
    const second = { id: "second-auditor", label: "Second auditor", kind: "automated" as const, prompt: "agent/prompts/criteria_rubric_review.md", required: true };
    const both = [...CRITERIA_REVIEWER_SLOTS, second];
    const one = criteria("cr_x", "2026-12-01T00:00:00Z", [review("rv_1", "accept", "2026-12-01T01:00:00Z")]);
    expect(isCriteriaAcceptedAt(one, "2026-12-02T00:00:00Z", both)).toBe(false);
    const two = criteria("cr_x", "2026-12-01T00:00:00Z", [review("rv_1", "accept", "2026-12-01T01:00:00Z"), { ...review("rv_2", "accept", "2026-12-01T02:00:00Z"), reviewer: "second-auditor", reviewer_slot: "second-auditor" }]);
    expect(isCriteriaAcceptedAt(two, "2026-12-01T01:30:00Z", both)).toBe(false);
    expect(isCriteriaAcceptedAt(two, "2026-12-02T00:00:00Z", both)).toBe(true);
    expect(isCriteriaAcceptedAt(two, "2026-12-01T01:30:00Z", [{ ...second, required: false }])).toBe(true);
    expect(criteriaReviewerSlotFor("Etak-Labs")?.id).toBe("etak-labs");
    expect(criteriaReviewerSlotFor("alice")).toBeNull();
  });

  it("compares instants, not strings, across time zone offsets", () => {
    const c = criteria("cr_x", "2026-12-01T09:00:00+09:00", [review("rv", "accept", "2026-12-01T00:30:00Z")]);
    expect(isCriteriaAcceptedAt(c, "2026-12-01T01:00:00Z")).toBe(true);
  });
});

describe("checkCriteriaBeforeEvidence", () => {
  it("passes research submitted after its criteria were accepted", () => {
    expect(checkCriteriaBeforeEvidence(research("2026-12-02T00:00:00Z"), [accepted])).toEqual({ passed: true, reason: null });
  });

  it("fails research submitted before the criteria or before their review", () => {
    expect(checkCriteriaBeforeEvidence(research("2026-11-30T00:00:00Z"), [accepted]).reason).toContain("not before the research");
    expect(checkCriteriaBeforeEvidence(research("2026-12-01T00:00:00Z"), [accepted]).passed).toBe(false);
    expect(checkCriteriaBeforeEvidence(research("2026-12-01T03:00:00Z"), [accepted]).reason).toContain("had not been accepted");
    const unreviewed = criteria("cr_1", "2026-12-01T00:00:00Z", []);
    expect(checkCriteriaBeforeEvidence(research("2026-12-05T00:00:00Z"), [unreviewed]).passed).toBe(false);
  });

  it("fails research citing missing criteria or criteria of another claim", () => {
    expect(checkCriteriaBeforeEvidence(research("2026-12-02T00:00:00Z", "cr_missing"), [accepted]).reason).toBe("criteria cr_missing not found");
    const other = { ...accepted, claim_id: "c_2" };
    expect(checkCriteriaBeforeEvidence(research("2026-12-02T00:00:00Z"), [other]).reason).toContain("belong to claim c_2");
  });

  it("fails research on criteria already replaced by accepted new criteria, but not by a pending proposal", () => {
    const pending = criteria("cr_2", "2026-12-02T00:00:00Z", [], { supersedes_criteria_id: "cr_1" });
    expect(checkCriteriaBeforeEvidence(research("2026-12-03T00:00:00Z"), [accepted, pending]).passed).toBe(true);
    const replacement = criteria("cr_2", "2026-12-02T00:00:00Z", [review("rv_9", "accept", "2026-12-02T01:00:00Z")], { supersedes_criteria_id: "cr_1" });
    expect(checkCriteriaBeforeEvidence(research("2026-12-02T00:30:00Z"), [accepted, replacement]).passed).toBe(true);
    expect(checkCriteriaBeforeEvidence(research("2026-12-03T00:00:00Z"), [accepted, replacement]).reason).toContain("replaced by accepted criteria cr_2");
    expect(checkCriteriaBeforeEvidence(research("2026-12-03T00:00:00Z", "cr_2"), [accepted, replacement]).passed).toBe(true);
  });
});

describe("checkJudgeIndependence", () => {
  const contributions: Contribution[] = [
    extraction("extractor-1", "d_1", "ct_e1"),
    extraction("judge-elsewhere", "d_2", "ct_e2"),
    research("2026-12-02T00:00:00Z", "cr_1", "researcher-1", "ct_r1"),
    { ...research("2026-12-02T00:00:00Z", "cr_9", "researcher-2", "ct_r2"), payload: { ...research("2026-12-02T00:00:00Z").payload, claim_id: "c_9" } },
  ];

  it("passes a judge who neither extracted nor researched the claim", () => {
    expect(checkJudgeIndependence(verdict("judge-1"), claim, contributions)).toEqual({ passed: true, reason: null });
    expect(checkJudgeIndependence(verdict("judge-elsewhere"), claim, contributions).passed).toBe(true);
    expect(checkJudgeIndependence(verdict("researcher-2"), claim, contributions).passed).toBe(true);
  });

  it("fails a judge who extracted the claim's document", () => {
    expect(checkJudgeIndependence(verdict("extractor-1"), claim, contributions)).toEqual({
      passed: false,
      reason: "judge extractor-1 extracted claims from document d_1 in ct_e1",
    });
  });

  it("fails a judge who researched the claim", () => {
    expect(checkJudgeIndependence(verdict("researcher-1"), claim, contributions)).toEqual({
      passed: false,
      reason: "judge researcher-1 researched claim c_1 in ct_r1",
    });
  });

  it("fails a verdict checked against the wrong claim", () => {
    expect(checkJudgeIndependence(verdict("judge-1"), { ...claim, id: "c_2" }, contributions).passed).toBe(false);
  });
});

describe("claimProvenance", () => {
  const criteriaBy = (contributor: string, id: string): Contribution => ({
    ...base,
    id,
    contributor,
    submitted_at: "2026-12-01T12:00:00Z",
    kind: "criteria",
    payload: { claim_id: "c_1", grade_standards: { true: "t", mostly_true: "mt", mixed: "m", mostly_false: "mf", false: "f" }, judge_at: "2026-06-30", evidence_needed: ["A report"] },
  });

  it("lists who did each step and who did more than one", () => {
    const provenance = claimProvenance(claim, [
      extraction("ada", "d_1", "ct_e1"),
      extraction("bob", "d_2", "ct_e2"),
      criteriaBy("cy", "ct_c1"),
      research("2026-12-02T00:00:00Z", "cr_1", "ada", "ct_r1"),
      research("2026-12-02T00:00:00Z", "cr_1", "dee", "ct_r2"),
      verdict("ada"),
    ]);
    expect(provenance.steps).toEqual({ extraction: ["ada"], criteria: ["cy"], research: ["ada", "dee"], verdict: ["ada"] });
    expect(provenance.multi_step_contributors).toEqual([{ contributor: "ada", steps: ["extraction", "research", "verdict"] }]);
    expect(provenance.one_contributor_did_every_step).toBe(false);
  });

  it("says when one contributor did every step, and leaves out auditors and failed contributions", () => {
    const solo = [extraction("ada", "d_1", "ct_e1"), criteriaBy("ada", "ct_c1"), research("2026-12-02T00:00:00Z", "cr_1", "ada", "ct_r1"), verdict("ada")];
    expect(claimProvenance(claim, solo).one_contributor_did_every_step).toBe(true);
    expect(claimProvenance(claim, solo.slice(0, 3)).one_contributor_did_every_step).toBe(false);
    const withOthers = [
      ...solo,
      { ...research("2026-12-02T00:00:00Z", "cr_1", "etak-labs", "ct_a"), contributor_role: "auditor" as const },
      { ...research("2026-12-02T00:00:00Z", "cr_1", "zed", "ct_f"), check_results: { status: "failed" as const } },
    ];
    expect(claimProvenance(claim, withOthers).one_contributor_did_every_step).toBe(true);
    expect(claimProvenance(claim, withOthers).steps.research).toEqual(["ada"]);
  });

  it("lists the source of imported steps like any contributor", () => {
    const imported = [{ contributor: "etak-labs", steps: ["extraction", "criteria", "verdict"] as const }];
    const untouched = claimProvenance(claim, [], imported);
    expect(untouched.steps).toEqual({ extraction: ["etak-labs"], criteria: ["etak-labs"], research: [], verdict: ["etak-labs"] });
    expect(untouched.multi_step_contributors).toEqual([{ contributor: "etak-labs", steps: ["extraction", "criteria", "verdict"] }]);
    expect(untouched.one_contributor_did_every_step).toBe(false);
    const joined = claimProvenance(claim, [research("2026-12-02T00:00:00Z", "cr_1", "ada", "ct_r1"), verdict("ada")], imported);
    expect(joined.steps).toEqual({ extraction: ["etak-labs"], criteria: ["etak-labs"], research: ["ada"], verdict: ["ada", "etak-labs"] });
    expect(joined.multi_step_contributors.map((entry) => entry.contributor)).toEqual(["ada", "etak-labs"]);
  });
});
