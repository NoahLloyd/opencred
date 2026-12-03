import { describe, expect, it } from "bun:test";
import {
  classifyJudgePanel,
  compareMeasuredGrades,
  compareWithKnownOutcome,
  describeKnownOutcomeSets,
  measureJudgeAgreement,
  measureKnownOutcomeAgreement,
  measureRerunStability,
  pairRerunGrades,
  rerunPairsFromSpotChecks,
  type MeasuredKnownOutcome,
  type MeasurementFigure,
  type VerdictGrade,
} from "../src/index.js";

function panel(claim_id: string, ...grades: VerdictGrade[]) {
  return { claim_id, judgements: grades.map((grade, i) => ({ judge: "j" + i, grade })) };
}

function known(set: string, claim_id: string, grade: VerdictGrade, extra: Partial<MeasuredKnownOutcome> = {}): MeasuredKnownOutcome {
  return { set, claim_id, claim_type: "prediction", grade, grader_kind: "independent", judgement_call: false, ...extra };
}

function counts(figure: MeasurementFigure): [number, number] {
  return [figure.count, figure.n];
}

describe("compareMeasuredGrades", () => {
  it("separates abstaining from disagreeing", () => {
    expect(compareMeasuredGrades("true", "true")).toBe("same_grade");
    expect(compareMeasuredGrades("unresolvable", "unresolvable")).toBe("same_grade");
    expect(compareMeasuredGrades("true", "unresolvable")).toBe("abstained");
    expect(compareMeasuredGrades("unresolvable", "false")).toBe("abstained");
    expect(compareMeasuredGrades("true", "mostly_true")).toBe("same_side");
    expect(compareMeasuredGrades("mostly_true", "mostly_false")).toBe("opposite_side");
    expect(compareMeasuredGrades("true", "false")).toBe("opposite_side");
  });

  it("puts mixed on both sides for same side and on neither for opposite side", () => {
    expect(compareMeasuredGrades("mixed", "true")).toBe("same_side");
    expect(compareMeasuredGrades("false", "mixed")).toBe("same_side");
  });

  it("keeps not_yet_due apart from abstaining", () => {
    expect(compareMeasuredGrades("not_yet_due", "unresolvable")).toBe("not_yet_due_differs");
    expect(compareMeasuredGrades("true", "not_yet_due")).toBe("not_yet_due_differs");
  });

  it("rejects values outside the scale", () => {
    expect(() => compareMeasuredGrades("unsettled" as VerdictGrade, "true")).toThrow("Not a verdict grade");
  });
});

describe("classifyJudgePanel", () => {
  it("classifies panels of two and three judges", () => {
    expect(classifyJudgePanel(["mixed", "mixed"])).toBe("agreed");
    expect(classifyJudgePanel(["unresolvable", "unresolvable"])).toBe("agreed");
    expect(classifyJudgePanel(["true", "unresolvable"])).toBe("abstained");
    expect(classifyJudgePanel(["true", "true", "unresolvable"])).toBe("abstained");
    expect(classifyJudgePanel(["true", "mostly_true"])).toBe("disagreed_same_side");
    expect(classifyJudgePanel(["true", "mostly_true", "unresolvable"])).toBe("disagreed_same_side");
    expect(classifyJudgePanel(["mostly_true", "mixed", "mostly_false"])).toBe("disagreed_opposite_side");
    expect(classifyJudgePanel(["true", "not_yet_due"])).toBe("not_yet_due_differs");
    expect(classifyJudgePanel(["unresolvable", "not_yet_due"])).toBe("not_yet_due_differs");
  });

  it("needs two grades", () => {
    expect(() => classifyJudgePanel(["true"])).toThrow("at least two");
  });
});

describe("measureJudgeAgreement", () => {
  const report = measureJudgeAgreement([
    panel("c1", "true", "true"),
    panel("c2", "true", "unresolvable"),
    panel("c3", "mostly_false", "unresolvable"),
    panel("c4", "true", "mostly_true"),
    panel("c5", "mostly_true", "false"),
    panel("c6", "false"),
    panel("c7", "mixed", "not_yet_due"),
  ]);

  it("counts every panel once and leaves single judges out", () => {
    expect(report.panels).toBe(6);
    expect(report.single_judge).toBe(1);
    expect(report.outcomes).toEqual({ agreed: 1, abstained: 2, disagreed_same_side: 1, disagreed_opposite_side: 1, not_yet_due_differs: 1 });
  });

  it("gives each figure its n and labels it as consistency", () => {
    expect(counts(report.figures.agreed)).toEqual([1, 6]);
    expect(counts(report.figures.abstained)).toEqual([2, 6]);
    expect(counts(report.figures.disagreed)).toEqual([2, 6]);
    expect(counts(report.figures.disagreed_same_side)).toEqual([1, 2]);
    expect(counts(report.figures.disagreed_opposite_side)).toEqual([1, 2]);
    expect(counts(report.figures.not_yet_due_differs)).toEqual([1, 6]);
    expect(report.figures.agreed.share).toBeCloseTo(1 / 6);
    for (const figure of Object.values(report.figures)) {
      expect(figure.measures).toBe("consistency");
      expect(figure.label).not.toMatch(/accura/i);
    }
  });

  it("counts abstentions by judge", () => {
    expect(report.abstentions_by_judge).toEqual({ j1: 2 });
  });

  it("returns null shares when nothing was measured", () => {
    const empty = measureJudgeAgreement([]);
    expect(empty.figures.agreed).toMatchObject({ count: 0, n: 0, share: null });
  });

  it("rejects a claim judged in two panels or a judge counted twice", () => {
    expect(() => measureJudgeAgreement([panel("c1", "true", "true"), panel("c1", "true", "true")])).toThrow("two judge panels");
    expect(() => measureJudgeAgreement([{ claim_id: "c1", judgements: [{ judge: "a", grade: "true" }, { judge: "a", grade: "false" }] }])).toThrow("judge appears twice");
  });
});

describe("re-run stability", () => {
  it("pairs every two runs of one step on one target", () => {
    const pairs = pairRerunGrades([
      { step: "research", target_id: "c1", grade: "true" },
      { step: "judging", target_id: "c1", grade: "true" },
      { step: "research", target_id: "c1", grade: "mostly_true" },
      { step: "research", target_id: "c1", grade: "unresolvable" },
      { step: "research", target_id: "c2", grade: "false" },
    ]);
    expect(pairs).toEqual([
      { step: "research", target_id: "c1", first: "true", rerun: "mostly_true" },
      { step: "research", target_id: "c1", first: "true", rerun: "unresolvable" },
      { step: "research", target_id: "c1", first: "mostly_true", rerun: "unresolvable" },
    ]);
  });

  it("reports research and judging re-runs separately", () => {
    const report = measureRerunStability([
      { step: "research", target_id: "c1", first: "true", rerun: "unresolvable" },
      { step: "research", target_id: "c2", first: "true", rerun: "false" },
      { step: "research", target_id: "c3", first: "mixed", rerun: "mixed" },
      { step: "judging", target_id: "c1", first: "true", rerun: "true" },
      { step: "judging", target_id: "c2", first: "true", rerun: "mostly_true" },
    ]);
    expect(report.research.pairs).toBe(3);
    expect(counts(report.research.figures.changed)).toEqual([2, 3]);
    expect(counts(report.research.figures.changed_abstained)).toEqual([1, 2]);
    expect(counts(report.research.figures.changed_opposite_side)).toEqual([1, 2]);
    expect(report.judging.pairs).toBe(2);
    expect(counts(report.judging.figures.changed)).toEqual([1, 2]);
    expect(counts(report.judging.figures.changed_same_side)).toEqual([1, 1]);
    expect(report.judging.figures.changed.label).toContain("Re-judging the same evidence");
    expect(report.research.figures.changed.measures).toBe("consistency");
  });

  it("takes judging re-runs from verdict spot checks only", () => {
    const base = {
      reasons: ["random" as const],
      original_contribution_id: "ct_o",
      original_contributor: "alice",
      original_model: "gpt-5",
      auditor_contribution_id: "ct_a",
      auditor: "etak",
      auditor_model: "claude-opus-5",
    };
    const pairs = rerunPairsFromSpotChecks([
      { ...base, task_id: "t1", kind: "verdict", verdict: { original_grade: "true", reference_grade: "unresolvable", agreement: "abstention_differs", grade_distance: null } },
      { ...base, task_id: "t2", kind: "research", research: { missed_by_original: [], failed_checks: [], original_items: 2 } },
    ]);
    expect(pairs).toEqual([{ step: "judging", target_id: "t1", first: "true", rerun: "unresolvable" }]);
  });

  it("reports no re-runs as zero pairs with no share", () => {
    const report = measureRerunStability([]);
    expect(report.research.figures.changed).toMatchObject({ count: 0, n: 0, share: null });
    expect(report.judging.pairs).toBe(0);
  });
});

describe("agreement with known outcomes", () => {
  it("relates a verdict to a settled outcome", () => {
    expect(compareWithKnownOutcome("true", "true")).toBe("exact");
    expect(compareWithKnownOutcome("unresolvable", "unresolvable")).toBe("exact");
    expect(compareWithKnownOutcome("mostly_true", "true")).toBe("same_side");
    expect(compareWithKnownOutcome("true", "false")).toBe("opposite_side");
    expect(compareWithKnownOutcome("unresolvable", "false")).toBe("opencred_abstained");
    expect(compareWithKnownOutcome("false", "unresolvable")).toBe("grader_unresolvable");
    expect(compareWithKnownOutcome("not_yet_due", "false")).toBe("opencred_not_yet_due");
    expect(() => compareWithKnownOutcome("true", "not_yet_due")).toThrow("not_yet_due");
  });

  const outcomes = [
    known("alpha", "a1", "true"),
    known("alpha", "a2", "false", { judgement_call: true }),
    known("alpha", "a3", "mostly_false"),
    known("alpha", "a4", "true"),
    known("alpha", "a5", "unresolvable"),
    known("alpha", "a6", "not_yet_due"),
    known("alpha", "a7", "true"),
    known("beta", "b1", "true", { grader_kind: "self" }),
    known("beta", "b2", "false", { grader_kind: "self" }),
  ];
  const report = measureKnownOutcomeAgreement(outcomes, [
    { claim_id: "a1", grade: "true" },
    { claim_id: "a2", grade: "true" },
    { claim_id: "a3", grade: "false" },
    { claim_id: "a4", grade: "unresolvable" },
    { claim_id: "a5", grade: "mixed" },
    { claim_id: "a6", grade: "true" },
    { claim_id: "b1", grade: "true" },
  ]);

  it("keeps self-graded sets apart and never pools", () => {
    expect(report.independent.map((set) => set.set)).toEqual(["alpha"]);
    expect(report.self.map((set) => set.set)).toEqual(["beta"]);
    expect(Object.keys(report)).toEqual(["independent", "self"]);
  });

  it("leaves out not-yet-due outcomes and counts outcomes without a verdict", () => {
    const alpha = report.independent[0]!;
    expect(alpha.records).toBe(7);
    expect(alpha.not_yet_due_excluded).toBe(1);
    expect(alpha.without_verdict).toBe(1);
    expect(alpha.all.compared).toBe(5);
  });

  it("reports exact, same side, opposite side and abstention with their n", () => {
    const { figures, relations } = report.independent[0]!.all;
    expect(relations).toEqual({ exact: 1, same_side: 1, opposite_side: 1, opencred_abstained: 1, grader_unresolvable: 1, opencred_not_yet_due: 0 });
    expect(counts(figures.exact)).toEqual([1, 5]);
    expect(counts(figures.same_side)).toEqual([2, 3]);
    expect(counts(figures.opposite_side)).toEqual([1, 3]);
    expect(counts(figures.abstained)).toEqual([1, 5]);
    for (const figure of Object.values(figures)) expect(figure.measures).toBe("accuracy");
  });

  it("reports every figure again without judgement calls", () => {
    const { compared, figures } = report.independent[0]!.without_judgement_calls;
    expect(compared).toBe(4);
    expect(counts(figures.exact)).toEqual([1, 4]);
    expect(counts(figures.opposite_side)).toEqual([0, 2]);
    expect(figures.exact.label).toContain("judgement calls left out");
  });

  it("rejects a set with two grader kinds, a duplicate claim or two verdicts for one claim", () => {
    expect(() => measureKnownOutcomeAgreement([known("x", "x1", "true"), known("x", "x2", "true", { grader_kind: "self" })], [])).toThrow("mixes grader kinds");
    expect(() => measureKnownOutcomeAgreement([known("x", "x1", "true"), known("y", "x1", "true")], [])).toThrow("twice");
    expect(() =>
      measureKnownOutcomeAgreement([known("x", "x1", "true")], [
        { claim_id: "x1", grade: "true" },
        { claim_id: "x1", grade: "false" },
      ]),
    ).toThrow("Two opencred verdicts");
  });
});

describe("describeKnownOutcomeSets", () => {
  it("counts grades, claim types and judgement calls per set", () => {
    const report = describeKnownOutcomeSets([
      known("beta", "b1", "true", { grader_kind: "self", judgement_call: true }),
      known("alpha", "a1", "not_yet_due"),
      known("alpha", "a2", "false", { claim_type: "promise" }),
    ]);
    expect(report.independent).toEqual([
      {
        set: "alpha",
        grader_kind: "independent",
        records: 2,
        claim_types: { prediction: 1, promise: 1 },
        grades: { true: 0, mostly_true: 0, mixed: 0, mostly_false: 0, false: 1, unresolvable: 0, not_yet_due: 1 },
        judgement_calls: 0,
      },
    ]);
    expect(report.self[0]).toMatchObject({ set: "beta", records: 1, judgement_calls: 1 });
  });
});
