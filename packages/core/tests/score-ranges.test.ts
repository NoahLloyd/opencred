import { describe, expect, it } from "bun:test";
import {
  betaInterval80,
  CHECK_WEIGHT_SINGLE_VERDICT,
  claimCheckCount,
  claimCheckWeight,
  rangeConfidence,
  SCORE_INSUFFICIENT_RECORD,
  SCORE_VALUE_BY_VERDICT,
  scoreRange,
  scoreRanges,
  type CheckedClaim,
  type ClaimType,
  type GradedVerdict,
  type ScoreRange,
  type VerdictGrade,
} from "../src/index.js";

type Checks = Pick<CheckedClaim, "verdicts" | "model_families" | "spot_checks_passed">;

const SINGLE: Checks = { verdicts: 1, model_families: ["anthropic"], spot_checks_passed: 0 };
const PANEL: Checks = { verdicts: 3, model_families: ["anthropic", "openai", "anthropic"], spot_checks_passed: 0 };
const WELL_CHECKED: Checks = { verdicts: 5, model_families: ["anthropic", "openai", "google", null, "openai"], spot_checks_passed: 1 };

function claim(grade: VerdictGrade, checks: Checks = SINGLE, claimType: ClaimType = "factual"): CheckedClaim {
  return { claim_type: claimType, grade, ...checks };
}

function claims(spec: Partial<Record<VerdictGrade, number>>, checks: Checks = SINGLE, claimType: ClaimType = "factual"): CheckedClaim[] {
  return Object.entries(spec).flatMap(([grade, n]) => Array.from({ length: n }, () => claim(grade as VerdictGrade, checks, claimType)));
}

function scored(range: ScoreRange): Extract<ScoreRange, { status: "scored" }> {
  if (range.status !== "scored") throw new Error("expected a scored range, got " + range.status);
  return range;
}

function width(range: ScoreRange): number {
  const { range: [low, high] } = scored(range);
  return high - low;
}

/** Deterministic shuffle (fixed linear congruential sequence) for order-independence checks. */
function shuffled<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  let state = seed;
  for (let i = out.length - 1; i > 0; i--) {
    state = (state * 1103515245 + 12345) % 2147483648;
    const j = state % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

describe("claim check weight", () => {
  it("counts a claim with one verdict as exactly 0.1, whether or not its family is known", () => {
    expect(claimCheckWeight(SINGLE)).toBe(CHECK_WEIGHT_SINGLE_VERDICT);
    expect(claimCheckWeight({ verdicts: 1, model_families: [null], spot_checks_passed: 0 })).toBe(0.1);
    expect(claimCheckWeight({ verdicts: 1, model_families: [], spot_checks_passed: 0 })).toBe(0.1);
  });

  it("follows w = 0.1 + 0.9 (1 - 0.75^checks), with checks = (verdicts - 1) + (families - 1) + 2 spot checks", () => {
    expect(claimCheckCount(PANEL)).toBe(3);
    expect(claimCheckWeight(PANEL)).toBeCloseTo(0.1 + 0.9 * (1 - 0.75 ** 3), 15);
    expect(claimCheckCount(WELL_CHECKED)).toBe(4 + 2 + 2);
    expect(claimCheckWeight(WELL_CHECKED)).toBeCloseTo(0.1 + 0.9 * (1 - 0.75 ** 8), 15);
  });

  it("ignores unknown families and repeats of a family", () => {
    expect(claimCheckCount({ verdicts: 4, model_families: ["openai", null, "openai", null], spot_checks_passed: 0 })).toBe(3);
  });

  it("rises with every further verdict, further known family and passed spot check, and stays below 1", () => {
    let previous = 0;
    for (let verdicts = 1; verdicts <= 30; verdicts++) {
      const weight = claimCheckWeight({ verdicts, model_families: ["anthropic"], spot_checks_passed: 0 });
      expect(weight).toBeGreaterThan(previous);
      expect(weight).toBeLessThan(1);
      previous = weight;
    }
    const families = ["anthropic", "openai", "google", "xai", "meta", "mistral"];
    previous = 0;
    for (let n = 1; n <= families.length; n++) {
      const weight = claimCheckWeight({ verdicts: 6, model_families: families.slice(0, n), spot_checks_passed: 0 });
      expect(weight).toBeGreaterThan(previous);
      previous = weight;
    }
    previous = 0;
    for (let spot = 0; spot <= 5; spot++) {
      const weight = claimCheckWeight({ ...PANEL, spot_checks_passed: spot });
      expect(weight).toBeGreaterThan(previous);
      previous = weight;
    }
    expect(claimCheckWeight({ verdicts: 200, model_families: families, spot_checks_passed: 50 })).toBeLessThanOrEqual(1);
  });

  it("counts a passed spot check as two checks", () => {
    expect(claimCheckWeight({ ...SINGLE, spot_checks_passed: 1 })).toBe(claimCheckWeight({ verdicts: 3, model_families: ["anthropic"], spot_checks_passed: 0 }));
  });

  it("rejects impossible inputs", () => {
    expect(() => claimCheckWeight({ verdicts: 0, model_families: [], spot_checks_passed: 0 })).toThrow(RangeError);
    expect(() => claimCheckWeight({ verdicts: 1.5, model_families: [], spot_checks_passed: 0 })).toThrow(RangeError);
    expect(() => claimCheckWeight({ verdicts: 1, model_families: [], spot_checks_passed: -1 })).toThrow(RangeError);
    expect(() => claimCheckWeight({ verdicts: 1, model_families: ["anthropic", "openai"], spot_checks_passed: 0 })).toThrow(RangeError);
  });
});

describe("claim check weight: contributors", () => {
  const FOUR_MODELS = ["anthropic", "openai", "google", "xai"];

  it("counts several verdicts from one contributor as one check, whatever model names are declared", () => {
    const oneAccount = { verdicts: 4, model_families: FOUR_MODELS, spot_checks_passed: 0, contributors: 1 };
    expect(claimCheckCount(oneAccount)).toBe(0);
    expect(claimCheckWeight(oneAccount)).toBe(CHECK_WEIGHT_SINGLE_VERDICT);
    expect(claimCheckWeight({ ...oneAccount, verdicts: 40, model_families: Array.from({ length: 40 }, (_, i) => FOUR_MODELS[i % 4]!) })).toBe(0.1);
  });

  it("uses min(verdicts, contributors) and at most one model family per contributor", () => {
    expect(claimCheckCount({ verdicts: 3, model_families: ["anthropic", "openai", "anthropic"], spot_checks_passed: 0, contributors: 2 })).toBe(2);
    expect(claimCheckCount({ verdicts: 4, model_families: FOUR_MODELS, spot_checks_passed: 0, contributors: 2 })).toBe(2);
    expect(claimCheckCount({ verdicts: 4, model_families: FOUR_MODELS, spot_checks_passed: 0, contributors: 4 })).toBe(6);
    expect(claimCheckCount({ verdicts: 4, model_families: ["anthropic", "anthropic", "anthropic", null], spot_checks_passed: 0, contributors: 3 })).toBe(2);
    expect(claimCheckCount({ verdicts: 2, model_families: ["anthropic", "openai"], spot_checks_passed: 1, contributors: 1 })).toBe(2);
  });

  it("counts every verdict and family, as before, when contributors is not given", () => {
    expect(claimCheckCount({ verdicts: 4, model_families: FOUR_MODELS, spot_checks_passed: 0 })).toBe(6);
    expect(claimCheckCount({ verdicts: 4, model_families: FOUR_MODELS, spot_checks_passed: 0, contributors: 4 })).toBe(
      claimCheckCount({ verdicts: 4, model_families: FOUR_MODELS, spot_checks_passed: 0 }),
    );
  });

  it("rejects contributor counts that cannot be", () => {
    expect(() => claimCheckCount({ verdicts: 2, model_families: [], spot_checks_passed: 0, contributors: 0 })).toThrow(RangeError);
    expect(() => claimCheckCount({ verdicts: 2, model_families: [], spot_checks_passed: 0, contributors: 3 })).toThrow("cannot have 3 contributors");
    expect(() => claimCheckCount({ verdicts: 2, model_families: [], spot_checks_passed: 0, contributors: 1.5 })).toThrow(RangeError);
  });

  it("widens a score range whose verdicts all come from one account, and leaves the midpoint alone", () => {
    const many = claims({ true: 20, false: 5 }, { verdicts: 4, model_families: FOUR_MODELS, spot_checks_passed: 0 });
    const asDeclared = scored(scoreRange(many));
    const oneAccount = scored(scoreRange(many.map((c) => ({ ...c, contributors: 1 }))));
    const single = scored(scoreRange(claims({ true: 20, false: 5 })));
    expect(oneAccount.midpoint).toBe(asDeclared.midpoint);
    expect(oneAccount.range).toEqual(single.range);
    expect(oneAccount.range[1] - oneAccount.range[0]).toBeGreaterThan(asDeclared.range[1] - asDeclared.range[0]);
    expect(oneAccount.inputs.weighted_claims).toBeCloseTo(2.5, 9);
    // The inputs still report what was recorded and declared.
    expect(oneAccount.inputs.verdicts_per_claim).toEqual({ min: 4, median: 4, max: 4 });
    expect(oneAccount.inputs.model_families.distinct).toEqual(["anthropic", "google", "openai", "xai"]);
  });
});

describe("scoreRange", () => {
  it("takes the midpoint from the full record and the range width from the check weights", () => {
    const pool = [...claims({ true: 4, mostly_false: 2 }), ...claims({ mixed: 1, false: 1 }, PANEL), ...claims({ mostly_true: 2 }, WELL_CHECKED)];
    let sum = 0;
    let weighted = 0;
    for (const c of pool) {
      sum += SCORE_VALUE_BY_VERDICT[c.grade as GradedVerdict];
      weighted += claimCheckWeight(c);
    }
    const mean = (2 + sum) / (4 + pool.length);
    const range = scored(scoreRange(pool));
    expect(range.midpoint).toBeCloseTo(100 * mean, 12);
    const [low, high] = betaInterval80(mean * (4 + weighted), (1 - mean) * (4 + weighted));
    expect(range.range[0]).toBeCloseTo(low, 9);
    expect(range.range[1]).toBeCloseTo(high, 9);
  });

  it("gives the same midpoint however well checked the claims are, with a wider range when lightly checked", () => {
    const mix = { true: 15, mostly_true: 10, false: 3 };
    const single = scored(scoreRange(claims(mix)));
    const checked = scored(scoreRange(claims(mix, WELL_CHECKED)));
    expect(single.midpoint).toBeCloseTo(checked.midpoint, 12);
    expect(single.midpoint).toBeCloseTo((100 * (2 + 15 + 7.5)) / 32, 12);
    expect(width(single)).toBeGreaterThan(1.5 * width(checked));
    expect(single.range[0]).toBeLessThan(single.midpoint);
    expect(single.range[1]).toBeGreaterThan(single.midpoint);
  });

  it("keeps a record of single-verdict claims wide and low confidence however many there are", () => {
    for (const n of [5, 20, 60, 120]) {
      const range = scored(scoreRange(claims({ true: Math.round(n * 0.8), false: n - Math.round(n * 0.8) })));
      expect(range.confidence).toBe("low");
      expect(range.inputs.weighted_claims).toBeCloseTo(0.1 * n, 9);
      expect(width(range)).toBeGreaterThan(20);
    }
  });

  it("narrows, and moves away from the prior, as every claim gains verdicts, families and passed spot checks", () => {
    const steps: Checks[] = [
      SINGLE,
      { verdicts: 2, model_families: ["anthropic"], spot_checks_passed: 0 },
      { verdicts: 2, model_families: ["anthropic", "openai"], spot_checks_passed: 0 },
      PANEL,
      { verdicts: 3, model_families: ["anthropic", "openai", "google"], spot_checks_passed: 0 },
      { verdicts: 3, model_families: ["anthropic", "openai", "google"], spot_checks_passed: 1 },
      WELL_CHECKED,
    ];
    const mixes: Partial<Record<VerdictGrade, number>>[] = [
      { true: 20 },
      { true: 12, mostly_true: 6, false: 2 },
      { mixed: 3, mostly_false: 4, false: 8 },
      { true: 1, mostly_true: 1, mixed: 1, mostly_false: 1, false: 1 },
      { mostly_true: 40, mostly_false: 10 },
    ];
    for (const mix of mixes) {
      let previous: Extract<ScoreRange, { status: "scored" }> | null = null;
      for (const checks of steps) {
        const range = scored(scoreRange(claims(mix, checks)));
        if (previous) {
          expect(width(range)).toBeLessThan(width(previous));
          expect(range.inputs.weighted_claims).toBeGreaterThan(previous.inputs.weighted_claims);
          expect(Math.abs(range.midpoint - 50)).toBeGreaterThanOrEqual(Math.abs(previous.midpoint - 50) - 1e-9);
        }
        previous = range;
      }
    }
  });

  it("counts a claim from its first verdict: no minimum number of verdicts", () => {
    const range = scored(scoreRange(claims({ true: 5 })));
    expect(range.inputs.n_resolved).toBe(5);
    expect(range.midpoint).toBeGreaterThan(50);
  });

  it("gives insufficient record under five resolved claims, still reporting its inputs", () => {
    const range = scoreRange([...claims({ true: 4 }, PANEL), ...claims({ unresolvable: 3, not_yet_due: 2 }, PANEL)]);
    expect(range.status).toBe("insufficient_record");
    if (range.status !== "insufficient_record") return;
    expect(range.label).toBe(SCORE_INSUFFICIENT_RECORD);
    expect(range.midpoint).toBeNull();
    expect(range.range).toBeNull();
    expect(range.confidence).toBeNull();
    expect(range.inputs.n_resolved).toBe(4);
    expect(range.inputs.weighted_claims).toBeCloseTo(4 * claimCheckWeight(PANEL), 12);
  });

  it("reports its inputs over the resolved claims only", () => {
    const pool = [
      claim("true", { verdicts: 1, model_families: [null], spot_checks_passed: 0 }),
      claim("mostly_true", { verdicts: 2, model_families: ["openai", "openai"], spot_checks_passed: 0 }),
      claim("mixed", { verdicts: 4, model_families: ["openai", "google", null, null], spot_checks_passed: 1 }),
      claim("false", { verdicts: 6, model_families: ["anthropic", "openai", "google"], spot_checks_passed: 2 }),
      claim("true", PANEL),
      claim("unresolvable", { verdicts: 9, model_families: ["xai"], spot_checks_passed: 4 }),
    ];
    const { inputs } = scoreRange(pool);
    expect(inputs.n_resolved).toBe(5);
    expect(inputs.verdicts_per_claim).toEqual({ min: 1, median: 3, max: 6 });
    expect(inputs.model_families).toEqual({ distinct: ["anthropic", "google", "openai"], per_claim: { min: 0, median: 2, max: 3 } });
    expect(inputs.spot_checks_passed).toBe(3);
    expect(scoreRange(pool.slice(0, 4)).inputs.verdicts_per_claim).toEqual({ min: 1, median: 3, max: 6 });
    expect(scoreRange([]).inputs).toEqual({
      n_resolved: 0,
      weighted_claims: 0,
      verdicts_per_claim: null,
      model_families: { distinct: [], per_claim: null },
      spot_checks_passed: 0,
    });
  });

  it("is reproducible: the same set of claims in any order gives identical output", () => {
    const pool = [
      ...claims({ true: 17, mostly_true: 9, mixed: 4, false: 3, unresolvable: 2 }),
      ...claims({ true: 8, mostly_false: 5 }, PANEL),
      ...claims({ mostly_true: 11, false: 2 }, WELL_CHECKED),
    ];
    const reference = JSON.stringify(scoreRange(pool));
    for (const seed of [1, 7, 42, 1234, 99991]) expect(JSON.stringify(scoreRange(shuffled(pool, seed)))).toBe(reference);
    expect(JSON.stringify(scoreRange(pool))).toBe(reference);
  });
});

describe("rangeConfidence", () => {
  it("needs 40 weighted claims and a range under 15 points for high, 15 and under 30 for medium", () => {
    expect(rangeConfidence(40, 14.99)).toBe("high");
    expect(rangeConfidence(39.99, 14)).toBe("medium");
    expect(rangeConfidence(40, 15)).toBe("medium");
    expect(rangeConfidence(15, 29.99)).toBe("medium");
    expect(rangeConfidence(14.99, 20)).toBe("low");
    expect(rangeConfidence(15, 30)).toBe("low");
  });

  it("rises to high once a large record is well checked", () => {
    expect(scored(scoreRange(claims({ true: 30, mostly_true: 15, mixed: 5 }))).confidence).toBe("low");
    expect(scored(scoreRange(claims({ true: 30, mostly_true: 15, mixed: 5 }, PANEL))).confidence).toBe("medium");
    expect(scored(scoreRange(claims({ true: 30, mostly_true: 15, mixed: 5 }, WELL_CHECKED))).confidence).toBe("high");
    // The record-size tier ignores how well checked the claims are.
    expect(scored(scoreRange(claims({ true: 30, mostly_true: 15, mixed: 5 }))).record_confidence).toBe("high");
    expect(scored(scoreRange(claims({ true: 30, mostly_true: 15, mixed: 5 }, WELL_CHECKED))).record_confidence).toBe("high");
  });
});

describe("scoreRanges", () => {
  it("scores each claim type on its own, pools the scored types for overall, and counts not_checkable", () => {
    const pool = [
      ...claims({ true: 6 }, PANEL, "factual"),
      ...claims({ false: 5 }, PANEL, "prediction"),
      ...claims({ true: 2 }, PANEL, "promise"),
      ...claims({ unresolvable: 3 }, SINGLE, "not_checkable"),
    ];
    const ranges = scoreRanges(pool);
    expect(ranges.not_checkable).toBe(3);
    expect(scored(ranges.by_type.factual).midpoint).toBeGreaterThan(50);
    expect(scored(ranges.by_type.prediction).midpoint).toBeLessThan(50);
    expect(ranges.by_type.promise.status).toBe("insufficient_record");
    expect(ranges.by_type.guidance.inputs.n_resolved).toBe(0);
    expect(ranges.overall).toEqual(scoreRange(pool.filter((c) => c.claim_type !== "not_checkable")));
    expect(ranges.overall.inputs.n_resolved).toBe(13);
  });
});
