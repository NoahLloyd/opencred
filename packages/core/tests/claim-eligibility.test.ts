import { describe, expect, it } from "bun:test";
import {
  FULL_EXTRACTIONS_REQUIRED,
  documentExtractionProgress,
  isClaimScoreEligible,
  recomputePersonScores,
  type QuoteCheckResult,
  type RecomputableClaim,
} from "../src/index.js";

const VERIFIED: QuoteCheckResult = { verified: true, checker_version: "qc-1.0.0", fuzzy_similarity: 1 };

describe("documentExtractionProgress", () => {
  it("needs full extractions from two distinct contributors; single claims and repeat extractors do not count", () => {
    expect(FULL_EXTRACTIONS_REQUIRED).toBe(2);
    const doc = { id: "d_1", extraction_complete: false };
    const one = documentExtractionProgress(doc, [
      { contributor: "alice", intake_kind: "single_submission" },
      { contributor: "bob", intake_kind: "document_extraction" },
      { contributor: "bob", intake_kind: "document_extraction" },
    ]);
    expect(one).toEqual({
      document_id: "d_1",
      full_extractors: ["bob"],
      extractions_needed: 1,
      complete: false,
      single_claim_submitted: true,
    });
    const two = documentExtractionProgress(doc, [
      { contributor: "carol", intake_kind: "document_extraction" },
      { contributor: "bob", intake_kind: "document_extraction" },
    ]);
    expect(two.complete).toBe(true);
    expect(two.extractions_needed).toBe(0);
    expect(two.full_extractors).toEqual(["bob", "carol"]);
    expect(two.single_claim_submitted).toBe(false);
  });

  it("treats a document already marked complete as complete", () => {
    const progress = documentExtractionProgress({ id: "d_2", extraction_complete: true }, []);
    expect(progress.complete).toBe(true);
    expect(progress.extractions_needed).toBe(0);
  });
});

describe("isClaimScoreEligible", () => {
  const docs = new Map([
    ["d_done", { id: "d_done", extraction_complete: true }],
    ["d_open", { id: "d_open", extraction_complete: false }],
  ]);

  it("counts extracted claims always and single claims only once their document is complete", () => {
    expect(isClaimScoreEligible({ document_id: "d_open", intake_kind: "document_extraction" }, docs)).toBe(true);
    expect(isClaimScoreEligible({ document_id: "d_open", intake_kind: "single_submission" }, docs)).toBe(false);
    expect(isClaimScoreEligible({ document_id: "d_done", intake_kind: "single_submission" }, docs)).toBe(true);
  });

  it("fails closed for a single claim whose document is unknown", () => {
    expect(isClaimScoreEligible({ document_id: "d_missing", intake_kind: "single_submission" }, docs)).toBe(false);
  });
});

describe("recomputePersonScores with the single-claim rule", () => {
  const claim = (id: string, document_id: string, intake_kind: RecomputableClaim["intake_kind"]): RecomputableClaim => ({
    id,
    person_id: "s_person",
    document_id,
    claim_type: "factual",
    quote_check: VERIFIED,
    stated_probability: null,
    intake_kind,
  });
  const claims = [
    ...Array.from({ length: 5 }, (_, i) => claim("c_x" + i, "d_open", "document_extraction")),
    claim("c_single_open", "d_open", "single_submission"),
    claim("c_single_done", "d_done", "single_submission"),
  ];
  const verdicts = claims.map((c) => ({ claim_id: c.id, grade: "true" as const }));
  const documents = [
    { id: "d_open", extraction_complete: false },
    { id: "d_done", extraction_complete: true },
  ];

  it("holds single claims on incomplete documents out of the sample and the score", () => {
    const result = recomputePersonScores(claims, verdicts, { seed: "s" }, documents);
    expect(result.incomplete_extraction_claim_ids).toEqual(["c_single_open"]);
    expect(result.sample.sampled.map((c) => c.id).sort()).toEqual(["c_single_done", "c_x0", "c_x1", "c_x2", "c_x3", "c_x4"]);
    expect(result.scores.by_type.factual.n_resolved).toBe(6);
  });

  it("holds every single claim when no documents are given", () => {
    const result = recomputePersonScores(claims, verdicts, { seed: "s" });
    expect(result.incomplete_extraction_claim_ids).toEqual(["c_single_done", "c_single_open"]);
    expect(result.scores.by_type.factual.n_resolved).toBe(5);
  });
});
