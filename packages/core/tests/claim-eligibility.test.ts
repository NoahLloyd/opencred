import { describe, expect, it } from "bun:test";
import {
  EMPTY_FULL_EXTRACTIONS_REQUIRED,
  FULL_EXTRACTIONS_REQUIRED,
  documentExtractionProgress,
  isClaimScoreEligible,
  recomputePersonScores,
  type QuoteCheckResult,
  type RecomputableClaim,
} from "../src/index.js";

const VERIFIED: QuoteCheckResult = { verified: true, checker_version: "qc-1.0.0", fuzzy_similarity: 1 };

const QUOTES = ["We will ship two million units in 2025.", "We will open 14 new markets.", "Revenue doubled last year.", "Our margin is 40 per cent."];

describe("documentExtractionProgress", () => {
  it("is complete after one full extraction with a verified claim; single claims do not count", () => {
    expect(FULL_EXTRACTIONS_REQUIRED).toBe(1);
    const doc = { id: "d_1", extraction_complete: false };
    const none = documentExtractionProgress(doc, [{ contributor: "alice", intake_kind: "single_submission", verified_quotes: [QUOTES[0]!] }]);
    expect(none).toEqual({
      document_id: "d_1",
      full_extractors: [],
      empty_full_extractors: [],
      extractions_needed: 1,
      complete: false,
      extractions_disagree: false,
      comparisons: [],
      single_claim_submitted: true,
    });
    const one = documentExtractionProgress(doc, [
      { contributor: "alice", intake_kind: "single_submission", verified_quotes: [QUOTES[0]!] },
      { contributor: "bob", intake_kind: "document_extraction", verified_quotes: QUOTES },
    ]);
    expect(one).toMatchObject({ full_extractors: ["bob"], empty_full_extractors: [], extractions_needed: 0, complete: true, extractions_disagree: false, comparisons: [] });
    const oneClaim = documentExtractionProgress(doc, [{ contributor: "bob", intake_kind: "document_extraction", verified_quotes: [QUOTES[0]!] }]);
    expect(oneClaim.complete).toBe(true);
  });

  it("is not complete after one full extraction that found no checkable claims", () => {
    expect(EMPTY_FULL_EXTRACTIONS_REQUIRED).toBe(2);
    const doc = { id: "d_5", extraction_complete: false };
    const empty = documentExtractionProgress(doc, [{ contributor: "mallory", intake_kind: "document_extraction", verified_quotes: [] }]);
    expect(empty).toMatchObject({ full_extractors: ["mallory"], empty_full_extractors: ["mallory"], extractions_needed: 1, complete: false });

    // The same account sending its empty extraction again, or under another model, changes nothing.
    const repeated = documentExtractionProgress(doc, [
      { contributor: "mallory", intake_kind: "document_extraction", verified_quotes: [] },
      { contributor: "mallory", intake_kind: "document_extraction", verified_quotes: [] },
      { contributor: "mallory", intake_kind: "document_extraction", verified_quotes: [] },
    ]);
    expect(repeated).toMatchObject({ empty_full_extractors: ["mallory"], extractions_needed: 1, complete: false });

    // A single claim beside the empty extraction does not complete the document either.
    const withSingle = documentExtractionProgress(doc, [
      { contributor: "mallory", intake_kind: "document_extraction", verified_quotes: [] },
      { contributor: "alice", intake_kind: "single_submission", verified_quotes: [QUOTES[0]!] },
    ]);
    expect(withSingle.complete).toBe(false);
  });

  it("is complete once two different contributors each extracted the document in full and found no checkable claims", () => {
    const doc = { id: "d_6", extraction_complete: false };
    const progress = documentExtractionProgress(doc, [
      { contributor: "mallory", intake_kind: "document_extraction", verified_quotes: [] },
      { contributor: "bob", intake_kind: "document_extraction", verified_quotes: [] },
    ]);
    expect(progress).toMatchObject({ full_extractors: ["bob", "mallory"], empty_full_extractors: ["bob", "mallory"], extractions_needed: 0, complete: true });
  });

  it("is complete when a second extraction finds a verified claim after an empty one", () => {
    const doc = { id: "d_7", extraction_complete: false };
    const progress = documentExtractionProgress(doc, [
      { contributor: "mallory", intake_kind: "document_extraction", verified_quotes: [] },
      { contributor: "bob", intake_kind: "document_extraction", verified_quotes: QUOTES },
    ]);
    expect(progress).toMatchObject({ empty_full_extractors: ["mallory"], extractions_needed: 0, complete: true, extractions_disagree: true });
  });

  it("still compares further full extractions and reports disagreement without reopening the document", () => {
    const doc = { id: "d_3", extraction_complete: false };
    const entries = [
      { contributor: "bob", intake_kind: "document_extraction" as const, verified_quotes: QUOTES },
      { contributor: "carol", intake_kind: "document_extraction" as const, verified_quotes: QUOTES.slice(0, 2) },
    ];
    const split = documentExtractionProgress(doc, entries);
    expect(split.complete).toBe(true);
    expect(split.extractions_needed).toBe(0);
    expect(split.extractions_disagree).toBe(true);
    expect(split.comparisons[0]!.comparison.match_share).toBe(0.5);

    const third = documentExtractionProgress(doc, [
      ...entries,
      { contributor: "dan", intake_kind: "document_extraction", verified_quotes: QUOTES.slice(0, 3) },
    ]);
    expect(third.extractions_disagree).toBe(false);
    expect(third.comparisons.map((pair) => [pair.a.contributor, pair.b.contributor, pair.comparison.broadly_match])).toEqual([
      ["bob", "carol", false],
      ["bob", "dan", true],
      ["carol", "dan", false],
    ]);
  });

  it("never pairs two extractions from the same contributor", () => {
    const progress = documentExtractionProgress({ id: "d_4", extraction_complete: false }, [
      { contributor: "bob", intake_kind: "document_extraction", verified_quotes: QUOTES },
      { contributor: "bob", intake_kind: "document_extraction", verified_quotes: QUOTES },
    ]);
    expect(progress.complete).toBe(true);
    expect(progress.comparisons).toEqual([]);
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
