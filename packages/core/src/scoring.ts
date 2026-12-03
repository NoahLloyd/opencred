import type {
  ClaimType,
  ConfidenceLevel,
  GradedVerdict,
  Interval80,
  ScoredClaimType,
  StatedProbability,
  SubScore,
  VerdictGrade,
} from "./generated/types.js";
import { SCORED_CLAIM_TYPES, VERDICT_GRADES, isGradedVerdict } from "./validate.js";

/** Numeric value of each graded verdict; unresolvable and not_yet_due are counted, never scored. */
export const SCORE_VALUE_BY_VERDICT: Readonly<Record<GradedVerdict, number>> = {
  true: 1,
  mostly_true: 0.75,
  mixed: 0.5,
  mostly_false: 0.25,
  false: 0,
};

/** Beta(2, 2) prior: a score of 50 worth four claims. */
export const SCORE_PRIOR_ALPHA = 2;
export const SCORE_PRIOR_BETA = 2;

/** Fewer resolved claims than this show "insufficient record" instead of a number. */
export const MIN_RESOLVED_FOR_SCORE = 5;
export const SCORE_INSUFFICIENT_RECORD = "insufficient record";

const INTERVAL_80_LOWER_PERCENTILE = 0.1;
const INTERVAL_80_UPPER_PERCENTILE = 0.9;

/** Confidence tier thresholds: minimum resolved claims and the interval width (points) a tier must stay under. */
export const CONFIDENCE_TIERS = {
  low: { min_resolved: 5 },
  medium: { min_resolved: 15, max_interval_width: 30 },
  high: { min_resolved: 40, max_interval_width: 15 },
} as const;

const LANCZOS_G = 7;
const LANCZOS_COEFFICIENTS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
  1.5056327351493116e-7,
];

/** Natural log of the gamma function for x > 0 (Lanczos approximation, about 15 significant digits). */
function logGamma(x: number): number {
  if (!(x > 0) || !Number.isFinite(x)) throw new RangeError("logGamma requires a finite x > 0, got " + x);
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const z = x - 1;
  let sum = LANCZOS_COEFFICIENTS[0]!;
  for (let i = 1; i < LANCZOS_COEFFICIENTS.length; i++) sum += LANCZOS_COEFFICIENTS[i]! / (z + i);
  const t = z + LANCZOS_G + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(sum);
}

/** Natural log of the beta function B(a, b). */
function logBeta(a: number, b: number): number {
  return logGamma(a) + logGamma(b) - logGamma(a + b);
}

function assertBetaParameters(a: number, b: number): void {
  if (!(a > 0) || !(b > 0) || !Number.isFinite(a) || !Number.isFinite(b)) {
    throw new RangeError("Beta parameters must be finite and > 0, got a=" + a + ", b=" + b);
  }
}

function incompleteBetaContinuedFraction(x: number, a: number, b: number): number {
  const tiny = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 1000; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-15) return h;
  }
  throw new Error("Incomplete beta continued fraction did not converge for x=" + x + ", a=" + a + ", b=" + b);
}

/** Regularised incomplete beta I_x(a, b), the CDF of Beta(a, b) at x (Lentz continued fraction). */
export function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  assertBetaParameters(a, b);
  if (Number.isNaN(x)) throw new RangeError("x must be a number");
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const logFront = a * Math.log(x) + b * Math.log1p(-x) - logBeta(a, b);
  if (x < (a + 1) / (a + b + 2)) return (Math.exp(logFront) * incompleteBetaContinuedFraction(x, a, b)) / a;
  return 1 - (Math.exp(logFront) * incompleteBetaContinuedFraction(1 - x, b, a)) / b;
}

/**
 * Inverse of the regularised incomplete beta: the x in [0, 1] with I_x(a, b) = p.
 * Newton steps on the Beta density, safeguarded by a shrinking bisection bracket so it always converges.
 */
export function inverseRegularizedIncompleteBeta(p: number, a: number, b: number): number {
  assertBetaParameters(a, b);
  if (!(p >= 0 && p <= 1)) throw new RangeError("p must be in [0, 1], got " + p);
  if (p === 0) return 0;
  if (p === 1) return 1;
  const logB = logBeta(a, b);
  let lo = 0;
  let hi = 1;
  let x = a / (a + b);
  for (let i = 0; i < 1100; i++) {
    const error = regularizedIncompleteBeta(x, a, b) - p;
    if (error === 0) return x;
    if (error < 0) lo = x;
    else hi = x;
    const density = Math.exp((a - 1) * Math.log(x) + (b - 1) * Math.log1p(-x) - logB);
    let next = x - error / density;
    if (!Number.isFinite(next) || next <= lo || next >= hi) next = lo + (hi - lo) / 2;
    if (next === lo || next === hi || Math.abs(next - x) <= 2 * Number.EPSILON * next) return next;
    x = next;
  }
  return x;
}

/** The q-quantile of Beta(a, b). */
export function betaQuantile(q: number, a: number, b: number): number {
  return inverseRegularizedIncompleteBeta(q, a, b);
}

/** 80% credible interval (10th and 90th percentiles) of Beta(a, b), on the 0–100 scale. */
export function betaInterval80(a: number, b: number): Interval80 {
  return [
    100 * betaQuantile(INTERVAL_80_LOWER_PERCENTILE, a, b),
    100 * betaQuantile(INTERVAL_80_UPPER_PERCENTILE, a, b),
  ];
}

/**
 * Confidence tier for a published score. A tier needs both its claim count and its width bound;
 * when the count qualifies but the interval is too wide, the score falls back to the highest tier
 * whose conditions both hold (low has no width bound). Returns null below the minimum record.
 */
export function confidenceTier(nResolved: number, intervalWidth: number): ConfidenceLevel | null {
  if (nResolved < CONFIDENCE_TIERS.low.min_resolved) return null;
  const { high, medium } = CONFIDENCE_TIERS;
  if (nResolved >= high.min_resolved && intervalWidth < high.max_interval_width) return "high";
  if (nResolved >= medium.min_resolved && intervalWidth < medium.max_interval_width) return "medium";
  return "low";
}

/** A claim with its published verdict, as scoring consumes it. */
export interface ScorableClaim {
  claim_type: ClaimType;
  grade: VerdictGrade;
  stated_probability?: StatedProbability | null;
}

export type ScoringVerdictCounts = Record<VerdictGrade, number>;

interface ClaimTypeScoreBase {
  claim_type: ScoredClaimType;
  /** Every verdict for this type, unresolvable and not_yet_due included. */
  counts: ScoringVerdictCounts;
  /** Claims with one of the five graded verdicts. */
  n_resolved: number;
  /** Sum of verdict values over resolved claims. */
  value_sum: number;
  /** Present on prediction records only. */
  brier?: BrierResult;
}

export type ClaimTypeScore =
  | (ClaimTypeScoreBase & { status: "scored"; sub_score: SubScore })
  | (ClaimTypeScoreBase & { status: "insufficient_record"; label: typeof SCORE_INSUFFICIENT_RECORD; sub_score: null });

export interface TrackRecordScores {
  by_type: Record<ScoredClaimType, ClaimTypeScore>;
  /** not_checkable claims are counted here and never scored. */
  not_checkable: number;
}

export interface BrierResult {
  /** Mean Brier score over eligible predictions; null when none are eligible. */
  brier_score: number | null;
  n_scored: number;
  excluded: {
    /** No stated probability, or one stated as "at least" or "at most". */
    no_exact_probability: number;
    /** Graded mixed: neither side of the forecast event happened. */
    mixed: number;
    /** unresolvable or not_yet_due. */
    unresolved: number;
  };
}

/** Binary outcome a graded verdict implies for a forecast event; mixed has no side. */
export const BRIER_OUTCOME_BY_VERDICT: Readonly<Record<GradedVerdict, 0 | 1 | null>> = {
  true: 1,
  mostly_true: 1,
  mixed: null,
  mostly_false: 0,
  false: 0,
};

function emptyCounts(): ScoringVerdictCounts {
  return Object.fromEntries(VERDICT_GRADES.map((grade) => [grade, 0])) as ScoringVerdictCounts;
}

/** Score one claim type's verdicts. Never combine types; call once per type. */
export function scoreClaimType(claimType: ScoredClaimType, grades: readonly VerdictGrade[]): ClaimTypeScore {
  const counts = emptyCounts();
  let nResolved = 0;
  let valueSum = 0;
  for (const grade of grades) {
    counts[grade] += 1;
    if (!isGradedVerdict(grade)) continue;
    nResolved += 1;
    valueSum += SCORE_VALUE_BY_VERDICT[grade];
  }
  const base = { claim_type: claimType, counts, n_resolved: nResolved, value_sum: valueSum };
  if (nResolved < MIN_RESOLVED_FOR_SCORE) {
    return { ...base, status: "insufficient_record", label: SCORE_INSUFFICIENT_RECORD, sub_score: null };
  }
  const alpha = SCORE_PRIOR_ALPHA + valueSum;
  const beta = SCORE_PRIOR_BETA + nResolved - valueSum;
  const interval = betaInterval80(alpha, beta);
  return {
    ...base,
    status: "scored",
    sub_score: {
      score: (100 * alpha) / (alpha + beta),
      interval_80: interval,
      n_resolved: nResolved,
      confidence: confidenceTier(nResolved, interval[1] - interval[0])!,
    },
  };
}

/**
 * Mean Brier score over predictions with a stated exact probability, against the binary outcome
 * in BRIER_OUTCOME_BY_VERDICT. Unresolved, mixed, and non-exact predictions are excluded and counted.
 */
export function brierScore(predictions: readonly Pick<ScorableClaim, "grade" | "stated_probability">[]): BrierResult {
  const excluded = { no_exact_probability: 0, mixed: 0, unresolved: 0 };
  let total = 0;
  let n = 0;
  for (const { grade, stated_probability } of predictions) {
    if (!isGradedVerdict(grade)) {
      excluded.unresolved += 1;
      continue;
    }
    if (stated_probability?.kind !== "exact") {
      excluded.no_exact_probability += 1;
      continue;
    }
    const outcome = BRIER_OUTCOME_BY_VERDICT[grade];
    if (outcome === null) {
      excluded.mixed += 1;
      continue;
    }
    total += (stated_probability.value - outcome) ** 2;
    n += 1;
  }
  return { brier_score: n === 0 ? null : total / n, n_scored: n, excluded };
}

/**
 * Score a person's claims separately per claim type. The prediction record also carries a Brier
 * result; its sub-score shows brier_score only once at least MIN_RESOLVED_FOR_SCORE predictions are eligible.
 */
export function scoreTrackRecord(claims: readonly ScorableClaim[]): TrackRecordScores {
  let notCheckable = 0;
  const byType = new Map<ScoredClaimType, ScorableClaim[]>(SCORED_CLAIM_TYPES.map((type) => [type, []]));
  for (const claim of claims) {
    const bucket = byType.get(claim.claim_type as ScoredClaimType);
    if (bucket) bucket.push(claim);
    else notCheckable += 1;
  }
  const entries = SCORED_CLAIM_TYPES.map((type): [ScoredClaimType, ClaimTypeScore] => {
    const typeClaims = byType.get(type)!;
    const record = scoreClaimType(type, typeClaims.map((claim) => claim.grade));
    if (type !== "prediction") return [type, record];
    const brier = brierScore(typeClaims);
    if (record.sub_score) {
      record.sub_score.brier_score = brier.n_scored >= MIN_RESOLVED_FOR_SCORE ? brier.brier_score : null;
    }
    return [type, { ...record, brier }];
  });
  return { by_type: Object.fromEntries(entries) as Record<ScoredClaimType, ClaimTypeScore>, not_checkable: notCheckable };
}
