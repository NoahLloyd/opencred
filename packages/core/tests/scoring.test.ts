import { describe, expect, it } from "bun:test";
import {
  betaInterval80,
  betaQuantile,
  BRIER_OUTCOME_BY_VERDICT,
  brierScore,
  confidenceTier,
  SCORE_INSUFFICIENT_RECORD,
  inverseRegularizedIncompleteBeta,
  regularizedIncompleteBeta,
  scoreClaimType,
  scoreTrackRecord,
  SCORE_VALUE_BY_VERDICT,
  type ScorableClaim,
  type StatedProbability,
  type VerdictGrade,
} from "../src/index.js";

function grades(spec: Partial<Record<VerdictGrade, number>>): VerdictGrade[] {
  return Object.entries(spec).flatMap(([grade, count]) => Array<VerdictGrade>(count).fill(grade as VerdictGrade));
}

function exact(value: number): StatedProbability {
  return { value, kind: "exact" };
}

const closedFormI72 = (x: number) => x ** 7 * (8 - 7 * x);

describe("verdict values", () => {
  it("maps the five graded verdicts to 1, 0.75, 0.5, 0.25, 0", () => {
    expect(SCORE_VALUE_BY_VERDICT).toEqual({ true: 1, mostly_true: 0.75, mixed: 0.5, mostly_false: 0.25, false: 0 });
  });
});

describe("scoreClaimType", () => {
  it("scores 5 true claims 77.78, not 100", () => {
    const record = scoreClaimType("factual", grades({ true: 5 }));
    expect(record.status).toBe("scored");
    expect(record.sub_score!.score).toBeCloseTo(77.7777777778, 9);
    expect(Math.round(record.sub_score!.score)).toBe(78);
    expect(record.sub_score!.n_resolved).toBe(5);
    expect(record.sub_score!.confidence).toBe("low");
  });

  it("gives 5 true claims the Beta(7, 2) interval, checked against I_x(7,2) = x^7(8 - 7x)", () => {
    const [low, high] = scoreClaimType("factual", grades({ true: 5 })).sub_score!.interval_80;
    expect(closedFormI72(low / 100)).toBeCloseTo(0.1, 12);
    expect(closedFormI72(high / 100)).toBeCloseTo(0.9, 12);
    expect(low).toBeCloseTo(59.37545062790737, 9);
    expect(high).toBeCloseTo(93.13739527471758, 9);
  });

  it("uses every graded value: one of each grade scores 50", () => {
    const record = scoreClaimType("promise", grades({ true: 1, mostly_true: 1, mixed: 1, mostly_false: 1, false: 1 }));
    expect(record.value_sum).toBe(2.5);
    expect(record.sub_score!.score).toBeCloseTo(50, 12);
  });

  it("shrinks 5 false claims to 22.22, not 0", () => {
    expect(scoreClaimType("prediction", grades({ false: 5 })).sub_score!.score).toBeCloseTo(22.2222222222, 9);
  });

  it.each([0, 4])("reports insufficient record with counts at n = %i", (n) => {
    const record = scoreClaimType("guidance", grades({ true: n, unresolvable: 3, not_yet_due: 2 }));
    expect(record.status).toBe("insufficient_record");
    expect(record.sub_score).toBeNull();
    if (record.status === "insufficient_record") expect(record.label).toBe(SCORE_INSUFFICIENT_RECORD);
    expect(record.n_resolved).toBe(n);
    expect(record.counts).toEqual({
      true: n,
      mostly_true: 0,
      mixed: 0,
      mostly_false: 0,
      false: 0,
      unresolvable: 3,
      not_yet_due: 2,
    });
  });

  it("counts unresolvable and not_yet_due without scoring them", () => {
    const withExtras = scoreClaimType("factual", grades({ true: 5, unresolvable: 20, not_yet_due: 7 }));
    const plain = scoreClaimType("factual", grades({ true: 5 }));
    expect(withExtras.sub_score).toEqual(plain.sub_score!);
    expect(withExtras.counts.unresolvable).toBe(20);
    expect(withExtras.counts.not_yet_due).toBe(7);
  });
});

describe("confidence tiers", () => {
  it.each([
    [5, "low"],
    [14, "low"],
    [15, "medium"],
    [39, "medium"],
  ] as const)("a split record of n = %i is %s", (n, tier) => {
    const half = Math.floor(n / 2);
    expect(scoreClaimType("factual", grades({ true: half, false: n - half })).sub_score!.confidence).toBe(tier);
  });

  it("n = 40 with a narrow interval is high", () => {
    const sub = scoreClaimType("factual", grades({ true: 40 })).sub_score!;
    expect(sub.interval_80[1] - sub.interval_80[0]).toBeLessThan(15);
    expect(sub.confidence).toBe("high");
  });

  it("n = 40 with a wide interval falls back to medium", () => {
    const sub = scoreClaimType("factual", grades({ true: 20, false: 20 })).sub_score!;
    expect(sub.interval_80[1] - sub.interval_80[0]).toBeGreaterThanOrEqual(15);
    expect(sub.confidence).toBe("medium");
  });

  it("has no tier below 5 resolved claims", () => {
    expect(confidenceTier(0, 0)).toBeNull();
    expect(confidenceTier(4, 0)).toBeNull();
  });

  it("applies count boundaries at 5, 14, 15, 39, 40", () => {
    expect(confidenceTier(5, 0)).toBe("low");
    expect(confidenceTier(14, 0)).toBe("low");
    expect(confidenceTier(15, 0)).toBe("medium");
    expect(confidenceTier(39, 0)).toBe("medium");
    expect(confidenceTier(40, 0)).toBe("high");
  });

  it("requires width strictly under 15 for high, falling back to medium", () => {
    expect(confidenceTier(40, 14.999999)).toBe("high");
    expect(confidenceTier(40, 15)).toBe("medium");
    expect(confidenceTier(400, 15)).toBe("medium");
  });

  it("requires width strictly under 30 for medium, falling back to low", () => {
    expect(confidenceTier(15, 29.999999)).toBe("medium");
    expect(confidenceTier(15, 30)).toBe("low");
    expect(confidenceTier(40, 30)).toBe("low");
  });

  it("places no width bound on low", () => {
    expect(confidenceTier(5, 100)).toBe("low");
  });
});

describe("Beta maths", () => {
  it("matches the closed form I_x(7, 2) = x^7(8 - 7x)", () => {
    for (const x of [0.001, 0.1, 0.25, 0.5, 0.75, 0.778, 0.9, 0.999]) {
      expect(regularizedIncompleteBeta(x, 7, 2)).toBeCloseTo(closedFormI72(x), 13);
    }
  });

  it("matches other closed forms and symmetry", () => {
    for (const x of [0.05, 0.3, 0.6, 0.95]) {
      expect(regularizedIncompleteBeta(x, 1, 1)).toBeCloseTo(x, 13);
      expect(regularizedIncompleteBeta(x, 4.5, 1)).toBeCloseTo(x ** 4.5, 13);
      expect(regularizedIncompleteBeta(x, 0.25, 1)).toBeCloseTo(x ** 0.25, 13);
      expect(regularizedIncompleteBeta(x, 1, 3)).toBeCloseTo(1 - (1 - x) ** 3, 13);
      expect(regularizedIncompleteBeta(x, 2.5, 4.75)).toBeCloseTo(1 - regularizedIncompleteBeta(1 - x, 4.75, 2.5), 13);
    }
    expect(regularizedIncompleteBeta(0.3, 2.5, 4.75)).toBeCloseTo(0.4330432194600619, 12);
    expect(regularizedIncompleteBeta(0, 2, 3)).toBe(0);
    expect(regularizedIncompleteBeta(1, 2, 3)).toBe(1);
  });

  it("inverts I_x(7, 2) and the arcsine law", () => {
    for (const p of [0.001, 0.1, 0.5, 0.9, 0.999]) {
      expect(closedFormI72(inverseRegularizedIncompleteBeta(p, 7, 2))).toBeCloseTo(p, 12);
      expect(betaQuantile(p, 0.5, 0.5)).toBeCloseTo(Math.sin((Math.PI * p) / 2) ** 2, 12);
      expect(betaQuantile(p, 3, 1)).toBeCloseTo(p ** (1 / 3), 12);
    }
    expect(inverseRegularizedIncompleteBeta(0, 3, 4)).toBe(0);
    expect(inverseRegularizedIncompleteBeta(1, 3, 4)).toBe(1);
  });

  it.each([
    [2, 2, 19.580010565909173, 80.41998943409084],
    [14.75, 9.25, 48.61644461763224, 73.86660247123697],
    [32.5, 11.5, 65.2008230753144, 82.04694009930093],
    [42, 2, 91.25272091600534, 98.75637435004798],
    [22, 22, 40.37605107974498, 59.62394892025502],
  ])("matches reference 80%% interval for Beta(%d, %d)", (a, b, low, high) => {
    const [l, h] = betaInterval80(a, b);
    expect(l).toBeCloseTo(low, 9);
    expect(h).toBeCloseTo(high, 9);
  });

  it("rejects invalid parameters", () => {
    expect(() => regularizedIncompleteBeta(0.5, 0, 1)).toThrow(RangeError);
    expect(() => inverseRegularizedIncompleteBeta(1.5, 2, 2)).toThrow(RangeError);
  });
});

describe("brierScore", () => {
  it("scores 0 for a certain correct forecast and 1 for a certain wrong one", () => {
    expect(brierScore([{ grade: "true", stated_probability: exact(1) }]).brier_score).toBe(0);
    expect(brierScore([{ grade: "false", stated_probability: exact(0) }]).brier_score).toBe(0);
    expect(brierScore([{ grade: "false", stated_probability: exact(1) }]).brier_score).toBe(1);
    expect(brierScore([{ grade: "true", stated_probability: exact(0) }]).brier_score).toBe(1);
  });

  it("scores 0.25 for a 50% forecast either way", () => {
    expect(brierScore([{ grade: "true", stated_probability: exact(0.5) }]).brier_score).toBe(0.25);
    expect(brierScore([{ grade: "false", stated_probability: exact(0.5) }]).brier_score).toBe(0.25);
  });

  it("maps mostly true to 1 and mostly false to 0, and averages", () => {
    expect(BRIER_OUTCOME_BY_VERDICT).toEqual({ true: 1, mostly_true: 1, mixed: null, mostly_false: 0, false: 0 });
    const result = brierScore([
      { grade: "mostly_true", stated_probability: exact(0.8) },
      { grade: "mostly_false", stated_probability: exact(0.8) },
    ]);
    expect(result.brier_score).toBeCloseTo((0.04 + 0.64) / 2, 15);
    expect(result.n_scored).toBe(2);
  });

  it("excludes non-exact probabilities, mixed, and unresolved verdicts, and counts them", () => {
    const result = brierScore([
      { grade: "true", stated_probability: exact(0.9) },
      { grade: "true", stated_probability: null },
      { grade: "true" },
      { grade: "true", stated_probability: { value: 0.8, kind: "at_least" } },
      { grade: "false", stated_probability: { value: 0.2, kind: "at_most" } },
      { grade: "mixed", stated_probability: exact(0.5) },
      { grade: "unresolvable", stated_probability: exact(0.5) },
      { grade: "not_yet_due", stated_probability: exact(0.5) },
    ]);
    expect(result.brier_score).toBeCloseTo(0.01, 15);
    expect(result.n_scored).toBe(1);
    expect(result.excluded).toEqual({ no_exact_probability: 4, mixed: 1, unresolved: 2 });
  });

  it("returns null when no prediction is eligible", () => {
    expect(brierScore([]).brier_score).toBeNull();
    expect(brierScore([{ grade: "mixed", stated_probability: exact(0.3) }]).brier_score).toBeNull();
  });
});

describe("scoreTrackRecord", () => {
  it("scores each claim type separately and never combines them", () => {
    const claims: ScorableClaim[] = [
      ...grades({ true: 5 }).map((grade): ScorableClaim => ({ claim_type: "factual", grade })),
      ...grades({ false: 5 }).map((grade): ScorableClaim => ({ claim_type: "prediction", grade })),
      ...grades({ true: 2 }).map((grade): ScorableClaim => ({ claim_type: "promise", grade })),
      { claim_type: "not_checkable", grade: "unresolvable" },
    ];
    const { by_type, not_checkable } = scoreTrackRecord(claims);
    expect(by_type.factual.sub_score!.score).toBeCloseTo(77.7777777778, 9);
    expect(by_type.prediction.sub_score!.score).toBeCloseTo(22.2222222222, 9);
    expect(by_type.promise.status).toBe("insufficient_record");
    expect(by_type.promise.n_resolved).toBe(2);
    expect(by_type.guidance.status).toBe("insufficient_record");
    expect(by_type.guidance.n_resolved).toBe(0);
    expect(not_checkable).toBe(1);
  });

  it("attaches Brier to predictions only, and to the sub-score from 5 eligible predictions", () => {
    const predictions = (count: number): ScorableClaim[] =>
      Array.from({ length: count }, () => ({ claim_type: "prediction", grade: "true", stated_probability: exact(0.5) }));
    const four = scoreTrackRecord([...predictions(4), { claim_type: "prediction", grade: "true" }]);
    expect(four.by_type.prediction.brier).toMatchObject({ brier_score: 0.25, n_scored: 4 });
    expect(four.by_type.prediction.sub_score!.brier_score).toBeNull();
    const five = scoreTrackRecord(predictions(5));
    expect(five.by_type.prediction.sub_score!.brier_score).toBe(0.25);
    expect(five.by_type.factual.brier).toBeUndefined();
  });
});
