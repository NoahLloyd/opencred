import { describe, expect, it } from "bun:test";
import {
  EXTRACTION_BROAD_MATCH_MIN_SHARE,
  compareDocumentExtractions,
  pairExtractionQuotes,
  verifiedExtractionQuotes,
  type ExtractionContribution,
} from "../src/index.js";

const A = [
  "We will ship two million units in 2025.",
  "We will open 14 new markets.",
  "Revenue doubled last year.",
  "Our margin is 40 per cent.",
];

describe("compareDocumentExtractions", () => {
  it("matches identical extractions after the quote check's normalisation", () => {
    const b = ["“We will ship two million units in 2025.”", "we will open 14 new markets.", "  Revenue   doubled last year.", "Our margin is 40 per cent…"];
    // Case differs in the second quote, so it is not the same after normalisation; the rest are.
    const result = compareDocumentExtractions(A, b);
    expect(result.matched).toBe(3);
    expect(result.only_in_a).toEqual(["We will open 14 new markets."]);
    expect(result.only_in_b).toEqual(["we will open 14 new markets."]);
    expect(result.match_share).toBe(0.75);
    expect(result.broadly_match).toBe(true);
    expect(EXTRACTION_BROAD_MATCH_MIN_SHARE).toBe(0.75);
  });

  it("pairs a quote with a longer or shorter span of the same statement", () => {
    const b = ["Thank you. We will ship two million units in 2025. Thanks.", "open 14 new markets", "Revenue doubled last year.", "Our margin is 40 per cent."];
    const result = compareDocumentExtractions(A, b);
    expect(result.matched).toBe(4);
    expect(result.only_in_a).toEqual([]);
    expect(result.only_in_b).toEqual([]);
    expect(result.broadly_match).toBe(true);
  });

  it("partial match: reports claims found by only one side and still broadly matches at three quarters", () => {
    const b = [A[0]!, A[1]!, A[2]!, "Our headcount will reach 500 by 2027."];
    const result = compareDocumentExtractions(A, b);
    expect(result.matched).toBe(3);
    expect(result.only_in_a).toEqual([A[3]!]);
    expect(result.only_in_b).toEqual(["Our headcount will reach 500 by 2027."]);
    expect(result.claims_in_a).toBe(4);
    expect(result.claims_in_b).toBe(4);
    expect(result.broadly_match).toBe(true);
  });

  it("partial match below the threshold: one side found half the other's claims", () => {
    const result = compareDocumentExtractions(A, A.slice(0, 2));
    expect(result.matched).toBe(2);
    expect(result.only_in_a).toEqual(A.slice(2));
    expect(result.only_in_b).toEqual([]);
    expect(result.match_share).toBe(0.5);
    expect(result.broadly_match).toBe(false);
  });

  it("mismatch: no shared claims", () => {
    const result = compareDocumentExtractions(A, ["Something else entirely was said.", "And another thing."]);
    expect(result.matched).toBe(0);
    expect(result.match_share).toBe(0);
    expect(result.broadly_match).toBe(false);
  });

  it("two empty extractions match; one empty against claims does not", () => {
    expect(compareDocumentExtractions([], []).broadly_match).toBe(true);
    expect(compareDocumentExtractions([], A.slice(0, 1)).broadly_match).toBe(false);
  });

  it("pairs one to one, so a repeated quote on one side matches only once", () => {
    const pairing = pairExtractionQuotes([A[0]!, A[0]!], [A[0]!]);
    expect(pairing.matched).toBe(1);
    expect(pairing.only_in_a).toEqual([A[0]!]);
  });

  it("never pairs quotes that normalise to nothing", () => {
    expect(pairExtractionQuotes(["“”"], ["“”"]).matched).toBe(0);
  });
});

describe("verifiedExtractionQuotes", () => {
  it("keeps only quotes whose quote check verified; a missing check counts as unverified", () => {
    const claim = (quote: string) => ({ quote }) as ExtractionContribution["payload"]["claims"][number];
    const contribution = {
      payload: { person_id: "s_1", document_id: "d_1", intake_kind: "document_extraction", claims: [claim("a"), claim("b"), claim("c")] },
      check_results: {
        status: "passed",
        quote_checks: [
          { verified: true, checker_version: "qc", fuzzy_similarity: 1 },
          { verified: false, checker_version: "qc", fuzzy_similarity: 0.2 },
        ],
      },
    } as unknown as ExtractionContribution;
    expect(verifiedExtractionQuotes(contribution)).toEqual(["a"]);
  });
});
