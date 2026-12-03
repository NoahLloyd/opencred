import type { ExtractionContribution } from "./generated/types.js";
import { normalizeCandidateQuote } from "./quote-check.js";

/**
 * Two full extractions of one document "broadly match" when each holds at least this share of the
 * other's verified claims: matched / max(claims in A, claims in B) >= 0.75.
 */
export const EXTRACTION_BROAD_MATCH_MIN_SHARE = 0.75;

/** The result of pairing two lists of verified quotes from extractions of the same document. */
export interface ExtractionQuotePairing {
  /** Claims both extractions found, paired one to one. */
  matched: number;
  /** Verified quotes only the first extraction holds, in its order. */
  only_in_a: string[];
  /** Verified quotes only the second extraction holds, in its order. */
  only_in_b: string[];
}

export interface ExtractionComparison extends ExtractionQuotePairing {
  /** Verified claims in each extraction. */
  claims_in_a: number;
  claims_in_b: number;
  /** matched / max(claims_in_a, claims_in_b); 1 when both found no claims. */
  match_share: number;
  /** True when match_share reaches EXTRACTION_BROAD_MATCH_MIN_SHARE. */
  broadly_match: boolean;
}

/**
 * Pairs verified quotes one to one after the quote check's normalisation: identical quotes first,
 * then quotes where one contains the other, since two agents often quote different spans of the
 * same statement. Quotes that normalise to the empty string never pair.
 */
export function pairExtractionQuotes(a: readonly string[], b: readonly string[]): ExtractionQuotePairing {
  const na = a.map(normalizeCandidateQuote);
  const nb = b.map(normalizeCandidateQuote);
  const usedA = na.map(() => false);
  const usedB = nb.map(() => false);
  let matched = 0;
  for (const exact of [true, false]) {
    for (let i = 0; i < na.length; i++) {
      const quote = na[i]!;
      if (usedA[i] || quote === "") continue;
      const j = nb.findIndex((other, k) => !usedB[k] && other !== "" && (exact ? other === quote : other.includes(quote) || quote.includes(other)));
      if (j === -1) continue;
      usedA[i] = true;
      usedB[j] = true;
      matched += 1;
    }
  }
  return { matched, only_in_a: a.filter((_, i) => !usedA[i]), only_in_b: b.filter((_, j) => !usedB[j]) };
}

/**
 * Compares two full extractions of one document by their verified quotes. They broadly match when
 * each holds at least EXTRACTION_BROAD_MATCH_MIN_SHARE of the other's claims. Two extractions that
 * both found no claims match; one empty extraction against a non-empty one does not.
 */
export function compareDocumentExtractions(a: readonly string[], b: readonly string[]): ExtractionComparison {
  const pairing = pairExtractionQuotes(a, b);
  const larger = Math.max(a.length, b.length);
  const share = larger === 0 ? 1 : pairing.matched / larger;
  return {
    ...pairing,
    claims_in_a: a.length,
    claims_in_b: b.length,
    match_share: share,
    broadly_match: share >= EXTRACTION_BROAD_MATCH_MIN_SHARE,
  };
}

/**
 * The quotes of an extraction contribution that passed the quote check. check_results.quote_checks[i]
 * belongs to payload.claims[i], as the verifier writes them; a missing check counts as unverified.
 */
export function verifiedExtractionQuotes(contribution: Pick<ExtractionContribution, "payload" | "check_results">): string[] {
  const checks = contribution.check_results.quote_checks ?? [];
  return contribution.payload.claims.filter((_, i) => checks[i]?.verified === true).map((claim) => claim.quote);
}
