import type { ClaimType, ConfidenceLevel, Interval80, ScoredClaimType, VerdictGrade } from "./generated/types.js";
import {
  CONFIDENCE_TIERS,
  MIN_RESOLVED_FOR_SCORE,
  SCORE_INSUFFICIENT_RECORD,
  SCORE_PRIOR_ALPHA,
  SCORE_PRIOR_BETA,
  SCORE_VALUE_BY_VERDICT,
  betaInterval80,
  confidenceTier,
} from "./scoring.js";
import { SCORED_CLAIM_TYPES, isGradedVerdict, isScoredClaimType } from "./validate.js";

/** Weight of a claim resting on one verdict and nothing else: a tenth of a fully checked claim. */
export const CHECK_WEIGHT_SINGLE_VERDICT = 0.1;
/** Share of a claim's remaining shortfall from full weight that each further check leaves. */
export const CHECK_WEIGHT_SHORTFALL_KEPT_PER_CHECK = 0.75;
/** Checks one passed spot check counts as. */
export const CHECKS_PER_PASSED_SPOT_CHECK = 2;

/** A claim with its published grade and how well that grade has been checked, as score ranges consume it. */
export interface CheckedClaim {
  claim_type: ClaimType;
  /** The claim's published grade. */
  grade: VerdictGrade;
  /** Verdicts recorded on the claim; at least 1 for a claim with a graded verdict. */
  verdicts: number;
  /**
   * Model family of each verdict (modelFamilyOf of its model), or null when unknown. Duplicates and
   * nulls are ignored: only distinct known families count.
   */
  model_families: readonly (string | null)[];
  /** Spot checks (auditor re-runs) of the claim that passed. */
  spot_checks_passed: number;
  /**
   * Distinct contributors behind the claim's verdicts (publicationLabel's contributors). The model
   * name on a verdict is declared by its contributor, so when this is given, several verdicts from
   * one contributor count as one check and model families count at most one per contributor. When
   * absent, every verdict and every distinct known family counts, as before the field existed.
   */
  contributors?: number;
}

/** Smallest, median and largest of a per-claim count; the median of an even number of claims is the mean of the middle two. */
export interface CountSummary {
  min: number;
  median: number;
  max: number;
}

/** What a score range rests on, over the resolved claims it scores. */
export interface ScoreRangeInputs {
  /** Claims with one of the five graded verdicts. */
  n_resolved: number;
  /** Sum of the claims' check weights: the resolved claims counted as fully checked claims. */
  weighted_claims: number;
  /** Verdicts recorded per resolved claim (not the number counted as checks); null when there are none. */
  verdicts_per_claim: CountSummary | null;
  model_families: {
    /** Distinct known model families across the resolved claims' verdicts, as declared, sorted. */
    distinct: string[];
    /** Distinct known model families per resolved claim, as declared; null when there are none. */
    per_claim: CountSummary | null;
  };
  /** Passed spot checks summed over the resolved claims. */
  spot_checks_passed: number;
}

export type ScoreRange =
  | {
      status: "scored";
      /** Posterior mean on the 0–100 scale, unrounded. */
      midpoint: number;
      /** 80% credible interval (10th and 90th percentiles), unrounded. */
      range: Interval80;
      confidence: ConfidenceLevel;
      /**
       * Confidence from the size of the record alone: the scoring.ts tier of the resolved claims
       * with every claim at full weight. Says how many claims there are, never how well checked.
       */
      record_confidence: ConfidenceLevel;
      inputs: ScoreRangeInputs;
    }
  | {
      status: "insufficient_record";
      label: typeof SCORE_INSUFFICIENT_RECORD;
      midpoint: null;
      range: null;
      confidence: null;
      record_confidence: null;
      inputs: ScoreRangeInputs;
    };

export interface ScoreRanges {
  /** Every resolved claim of the four scored types, pooled. */
  overall: ScoreRange;
  by_type: Record<ScoredClaimType, ScoreRange>;
  /** not_checkable claims are counted here and never scored. */
  not_checkable: number;
}

function assertCount(name: string, value: number, min: number): void {
  if (!Number.isInteger(value) || value < min) throw new RangeError(name + " must be an integer >= " + min + ", got " + value);
}

function distinctFamilies(claim: Pick<CheckedClaim, "model_families">): string[] {
  const families = new Set<string>();
  for (const family of claim.model_families) if (family !== null) families.add(family);
  return [...families].sort();
}

/** What the check count of a claim reads. */
export type ClaimChecks = Pick<CheckedClaim, "verdicts" | "model_families" | "spot_checks_passed" | "contributors">;

/**
 * Checks behind a claim's grade beyond its first verdict: one per further verdict, one per further
 * distinct known model family, and CHECKS_PER_PASSED_SPOT_CHECK per passed spot check. A first family,
 * known or not, adds nothing: a single verdict has no second opinion to differ from.
 *
 * When the claim gives its number of contributors, verdicts count as min(verdicts, contributors) and
 * model families as min(distinct known families, contributors): the model name on a verdict is
 * declared by the contributor, so one account sending several verdicts under several model names
 * adds no check.
 */
export function claimCheckCount(claim: ClaimChecks): number {
  assertCount("verdicts", claim.verdicts, 1);
  assertCount("spot_checks_passed", claim.spot_checks_passed, 0);
  const declaredFamilies = distinctFamilies(claim).length;
  if (declaredFamilies > claim.verdicts) {
    throw new RangeError("A claim with " + claim.verdicts + " verdicts cannot have " + declaredFamilies + " model families");
  }
  let verdicts = claim.verdicts;
  let families = declaredFamilies;
  if (claim.contributors !== undefined) {
    assertCount("contributors", claim.contributors, 1);
    if (claim.contributors > claim.verdicts) {
      throw new RangeError("A claim with " + claim.verdicts + " verdicts cannot have " + claim.contributors + " contributors");
    }
    verdicts = claim.contributors;
    families = Math.min(families, claim.contributors);
  }
  return verdicts - 1 + Math.max(0, families - 1) + CHECKS_PER_PASSED_SPOT_CHECK * claim.spot_checks_passed;
}

/**
 * How much a resolved claim counts, in (0, 1): w = 0.1 + 0.9 * (1 - 0.75^checks). One verdict counts
 * 0.1; each further check removes a quarter of what is left. Increases with every further counted
 * verdict, further counted known family and passed spot check (see claimCheckCount), and never
 * reaches 1.
 */
export function claimCheckWeight(claim: ClaimChecks): number {
  const checks = claimCheckCount(claim);
  return CHECK_WEIGHT_SINGLE_VERDICT + (1 - CHECK_WEIGHT_SINGLE_VERDICT) * (1 - CHECK_WEIGHT_SHORTFALL_KEPT_PER_CHECK ** checks);
}

/**
 * Confidence level of a score range. High needs at least 40 weighted claims and a range narrower
 * than 15 points; medium needs at least 15 weighted claims and a range narrower than 30 points;
 * anything else with at least five resolved claims is low. With every claim at full weight these
 * are the confidence tiers of scoring.ts.
 */
export function rangeConfidence(weightedClaims: number, rangeWidth: number): ConfidenceLevel {
  const { high, medium } = CONFIDENCE_TIERS;
  if (weightedClaims >= high.min_resolved && rangeWidth < high.max_interval_width) return "high";
  if (weightedClaims >= medium.min_resolved && rangeWidth < medium.max_interval_width) return "medium";
  return "low";
}

function summarise(values: number[]): CountSummary | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  const median = sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
  return { min: sorted[0]!, median, max: sorted[sorted.length - 1]! };
}

/**
 * Scores a pool of claims as one range. Unresolved claims (unresolvable, not_yet_due) are ignored.
 * The midpoint is the posterior mean of the Beta(2, 2) prior with every resolved claim at full
 * weight: m = (2 + sum of x) / (4 + n), times 100. How well checked the claims are sets only the
 * width: the range is the 10th and 90th percentiles of Beta(m s, (1 - m) s), where s = 4 + the sum
 * of the claims' check weights. With every weight at 1 this is exactly the scoring.ts score and
 * interval. Fewer than five resolved claims give "insufficient record". Sums run over the claims
 * sorted by (weight, value), so the result never depends on input order.
 */
export function scoreRange(claims: readonly CheckedClaim[]): ScoreRange {
  const resolved = claims.filter((claim) => isGradedVerdict(claim.grade));
  const terms = resolved
    .map((claim) => ({ weight: claimCheckWeight(claim), value: SCORE_VALUE_BY_VERDICT[claim.grade as keyof typeof SCORE_VALUE_BY_VERDICT] }))
    .sort((a, b) => a.weight - b.weight || a.value - b.value);
  let weighted = 0;
  let fullValue = 0;
  for (const { weight, value } of terms) {
    weighted += weight;
    fullValue += value;
  }
  const families = new Set<string>();
  for (const claim of resolved) for (const family of distinctFamilies(claim)) families.add(family);
  const inputs: ScoreRangeInputs = {
    n_resolved: resolved.length,
    weighted_claims: weighted,
    verdicts_per_claim: summarise(resolved.map((claim) => claim.verdicts)),
    model_families: {
      distinct: [...families].sort(),
      per_claim: summarise(resolved.map((claim) => distinctFamilies(claim).length)),
    },
    spot_checks_passed: resolved.reduce((sum, claim) => sum + claim.spot_checks_passed, 0),
  };
  if (resolved.length < MIN_RESOLVED_FOR_SCORE) {
    return { status: "insufficient_record", label: SCORE_INSUFFICIENT_RECORD, midpoint: null, range: null, confidence: null, record_confidence: null, inputs };
  }
  // Midpoint: the posterior mean with every claim at full weight (the scoring.ts score).
  const fullAlpha = SCORE_PRIOR_ALPHA + fullValue;
  const fullBeta = SCORE_PRIOR_BETA + resolved.length - fullValue;
  const mean = fullAlpha / (fullAlpha + fullBeta);
  // Range: a Beta with that mean whose effective size is the prior plus the weighted claims, so it
  // is wide while claims are lightly checked and narrows as their weights rise.
  const size = SCORE_PRIOR_ALPHA + SCORE_PRIOR_BETA + weighted;
  const range = betaInterval80(mean * size, (1 - mean) * size);
  const fullRange = betaInterval80(fullAlpha, fullBeta);
  return {
    status: "scored",
    midpoint: 100 * mean,
    range,
    confidence: rangeConfidence(weighted, range[1] - range[0]),
    record_confidence: confidenceTier(resolved.length, fullRange[1] - fullRange[0])!,
    inputs,
  };
}

/**
 * A person's score ranges: one per scored claim type (never combining types) and an overall range
 * over every resolved claim of the scored types. Pure and deterministic: the same set of claims
 * always gives the same result, whatever their order. Rerun it whenever a claim's grade or checks change.
 */
export function scoreRanges(claims: readonly CheckedClaim[]): ScoreRanges {
  let notCheckable = 0;
  const byType = new Map<ScoredClaimType, CheckedClaim[]>(SCORED_CLAIM_TYPES.map((type) => [type, []]));
  for (const claim of claims) {
    if (isScoredClaimType(claim.claim_type)) byType.get(claim.claim_type)!.push(claim);
    else notCheckable += 1;
  }
  return {
    overall: scoreRange(claims.filter((claim) => isScoredClaimType(claim.claim_type))),
    by_type: Object.fromEntries(SCORED_CLAIM_TYPES.map((type) => [type, scoreRange(byType.get(type)!)])) as Record<
      ScoredClaimType,
      ScoreRange
    >,
    not_checkable: notCheckable,
  };
}
