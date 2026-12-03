import type { ClaimType, GradedVerdict, VerdictGrade } from "./generated/types.js";
import type { SpotCheckResult } from "./spot-checks.js";
import { GRADED_VERDICTS, isGradedVerdict, VERDICT_GRADES } from "./validate.js";

/**
 * What a figure measures. Consistency is agreement between judges or between runs of one step;
 * accuracy is agreement with an outcome someone else published. Agreement between models is never
 * accuracy.
 */
export type MeasurementKind = "consistency" | "accuracy";

/** One reported number: a count out of n, with a label saying what it counts and what it measures. */
export interface MeasurementFigure {
  label: string;
  measures: MeasurementKind;
  count: number;
  n: number;
  /** count / n, or null when n is 0. */
  share: number | null;
}

/**
 * How two grades for the same claim relate. abstained: one is unresolvable and the other a graded
 * verdict. not_yet_due_differs: one is not_yet_due and the other is anything else. same_side and
 * opposite_side: both graded and different, with mixed on both sides for the same-side test and on
 * neither side for the opposite-side test, as in the publication rule.
 */
export type MeasuredGradeRelation = "same_grade" | "abstained" | "not_yet_due_differs" | "same_side" | "opposite_side";

export const MEASURED_GRADE_RELATIONS: readonly MeasuredGradeRelation[] = [
  "same_grade",
  "abstained",
  "not_yet_due_differs",
  "same_side",
  "opposite_side",
] as const;

const MIXED_POSITION = GRADED_VERDICTS.indexOf("mixed");

function sideOf(grade: GradedVerdict): number {
  return Math.sign(MIXED_POSITION - GRADED_VERDICTS.indexOf(grade));
}

function measurementFigure(label: string, measures: MeasurementKind, count: number, n: number): MeasurementFigure {
  return { label, measures, count, n, share: n === 0 ? null : count / n };
}

function zeroCounts<K extends string>(keys: readonly K[]): Record<K, number> {
  return Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function assertVerdictGrade(grade: string, where: string): asserts grade is VerdictGrade {
  if (!(VERDICT_GRADES as readonly string[]).includes(grade)) throw new Error("Not a verdict grade in " + where + ": " + JSON.stringify(grade));
}

/** Relates two grades for one claim; symmetric in its arguments. */
export function compareMeasuredGrades(a: VerdictGrade, b: VerdictGrade): MeasuredGradeRelation {
  assertVerdictGrade(a, "compareMeasuredGrades");
  assertVerdictGrade(b, "compareMeasuredGrades");
  if (a === b) return "same_grade";
  if (a === "not_yet_due" || b === "not_yet_due") return "not_yet_due_differs";
  if (!isGradedVerdict(a) || !isGradedVerdict(b)) return "abstained";
  return sideOf(a) * sideOf(b) < 0 ? "opposite_side" : "same_side";
}

// ---------------------------------------------------------------------------------------------
// Agreement between judges (consistency)
// ---------------------------------------------------------------------------------------------

export interface JudgePanelJudgement {
  /** Who judged: a contributor id, or a role such as "judge A" for imported records. */
  judge: string;
  grade: VerdictGrade;
}

export interface JudgePanelGrades {
  claim_id: string;
  judgements: JudgePanelJudgement[];
}

/**
 * How one claim's judges compare. agreed: every judge gave the same grade (all abstaining included).
 * disagreed_same_side / disagreed_opposite_side: at least two different graded verdicts, whatever
 * else the panel holds. not_yet_due_differs: no graded disagreement, and a not_yet_due beside some
 * other grade. abstained: every graded verdict identical, and at least one judge unresolvable.
 */
export type JudgePanelOutcome = "agreed" | "abstained" | "disagreed_same_side" | "disagreed_opposite_side" | "not_yet_due_differs";

export const JUDGE_PANEL_OUTCOMES: readonly JudgePanelOutcome[] = [
  "agreed",
  "abstained",
  "disagreed_same_side",
  "disagreed_opposite_side",
  "not_yet_due_differs",
] as const;

/** Classifies one panel of two or more judges' grades for the same claim. */
export function classifyJudgePanel(grades: readonly VerdictGrade[]): JudgePanelOutcome {
  if (grades.length < 2) throw new Error("A judge panel needs at least two grades, got " + grades.length);
  for (const grade of grades) assertVerdictGrade(grade, "classifyJudgePanel");
  if (grades.every((grade) => grade === grades[0])) return "agreed";
  const graded = [...new Set(grades.filter(isGradedVerdict))];
  if (graded.length > 1) {
    const sides = graded.map(sideOf);
    return sides.includes(1) && sides.includes(-1) ? "disagreed_opposite_side" : "disagreed_same_side";
  }
  if (grades.includes("not_yet_due")) return "not_yet_due_differs";
  return "abstained";
}

export interface JudgeAgreementReport {
  /** Claims with at least two judgements; every figure except single_judge is out of these. */
  panels: number;
  /** Claims left out because they had fewer than two judgements. */
  single_judge: number;
  outcomes: Record<JudgePanelOutcome, number>;
  /** In abstained panels, how many abstentions came from each judge, sorted by judge. */
  abstentions_by_judge: Record<string, number>;
  figures: {
    agreed: MeasurementFigure;
    abstained: MeasurementFigure;
    disagreed: MeasurementFigure;
    disagreed_same_side: MeasurementFigure;
    disagreed_opposite_side: MeasurementFigure;
    not_yet_due_differs: MeasurementFigure;
  };
}

/**
 * Agreement between judges on the same claims. This is consistency: judges agreeing with each other
 * says nothing about whether they are right. Abstaining (one judge unresolvable, another committed)
 * and disagreeing (two different graded verdicts) are counted apart, and disagreements are split
 * into same side and opposite side.
 */
export function measureJudgeAgreement(panels: readonly JudgePanelGrades[]): JudgeAgreementReport {
  const outcomes = zeroCounts(JUDGE_PANEL_OUTCOMES);
  const abstentions = new Map<string, number>();
  const seen = new Set<string>();
  let counted = 0;
  let singleJudge = 0;
  for (const panel of panels) {
    if (seen.has(panel.claim_id)) throw new Error("Claim appears in two judge panels: " + panel.claim_id);
    seen.add(panel.claim_id);
    const judges = new Set(panel.judgements.map((j) => j.judge));
    if (judges.size !== panel.judgements.length) throw new Error("A judge appears twice on claim " + panel.claim_id);
    if (panel.judgements.length < 2) {
      singleJudge += 1;
      continue;
    }
    counted += 1;
    const outcome = classifyJudgePanel(panel.judgements.map((j) => j.grade));
    outcomes[outcome] += 1;
    if (outcome !== "abstained") continue;
    for (const judgement of panel.judgements) {
      if (judgement.grade === "unresolvable") abstentions.set(judgement.judge, (abstentions.get(judgement.judge) ?? 0) + 1);
    }
  }
  const disagreed = outcomes.disagreed_same_side + outcomes.disagreed_opposite_side;
  return {
    panels: counted,
    single_judge: singleJudge,
    outcomes,
    abstentions_by_judge: Object.fromEntries([...abstentions].sort(([a], [b]) => compareStrings(a, b))),
    figures: {
      agreed: measurementFigure("Judges gave the same grade", "consistency", outcomes.agreed, counted),
      abstained: measurementFigure("One judge found the evidence insufficient while another gave a verdict", "consistency", outcomes.abstained, counted),
      disagreed: measurementFigure("Judges gave different verdicts", "consistency", disagreed, counted),
      disagreed_same_side: measurementFigure("Of the different verdicts: same side, differing in degree", "consistency", outcomes.disagreed_same_side, disagreed),
      disagreed_opposite_side: measurementFigure("Of the different verdicts: opposite sides", "consistency", outcomes.disagreed_opposite_side, disagreed),
      not_yet_due_differs: measurementFigure("One judge found the claim not yet due while another did not", "consistency", outcomes.not_yet_due_differs, counted),
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Stability on re-runs (consistency)
// ---------------------------------------------------------------------------------------------

/** research: the evidence was gathered again and then judged; judging: the same evidence was judged again. */
export type RerunStep = "research" | "judging";

export const RERUN_STEPS: readonly RerunStep[] = ["research", "judging"] as const;

export interface RerunGradePair {
  step: RerunStep;
  /** The claim (or claim and criteria) both runs worked on. */
  target_id: string;
  first: VerdictGrade;
  rerun: VerdictGrade;
}

export interface RerunGrade {
  step: RerunStep;
  target_id: string;
  grade: VerdictGrade;
}

/**
 * Pairs every two runs of the same step on the same target, in input order (first, later). A target
 * with k runs gives k(k-1)/2 pairs; a target with one run gives none.
 */
export function pairRerunGrades(runs: readonly RerunGrade[]): RerunGradePair[] {
  const groups = new Map<string, RerunGrade[]>();
  for (const run of runs) {
    const key = run.step + "\u0000" + run.target_id;
    const group = groups.get(key) ?? [];
    group.push(run);
    groups.set(key, group);
  }
  const pairs: RerunGradePair[] = [];
  for (const group of groups.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        pairs.push({ step: group[i]!.step, target_id: group[i]!.target_id, first: group[i]!.grade, rerun: group[j]!.grade });
      }
    }
  }
  return pairs;
}

/**
 * Judging re-runs from spot checks (5.3): each verdict spot check is an auditor judging the same claim
 * and criteria again, paired with the original verdict and keyed by its spot-check task. Extraction
 * and research spot checks compare quotes and evidence, not verdicts, so they give no pairs.
 */
export function rerunPairsFromSpotChecks(results: readonly SpotCheckResult[]): RerunGradePair[] {
  return results.flatMap((result) =>
    result.kind === "verdict"
      ? [{ step: "judging" as const, target_id: result.task_id, first: result.verdict.original_grade, rerun: result.verdict.reference_grade }]
      : [],
  );
}

export interface RerunStepStability {
  step: RerunStep;
  pairs: number;
  relations: Record<MeasuredGradeRelation, number>;
  figures: {
    changed: MeasurementFigure;
    changed_abstained: MeasurementFigure;
    changed_same_side: MeasurementFigure;
    changed_opposite_side: MeasurementFigure;
    changed_not_yet_due: MeasurementFigure;
  };
}

export type RerunStabilityReport = Record<RerunStep, RerunStepStability>;

const RERUN_STEP_WORDS: Record<RerunStep, string> = {
  research: "Re-running research",
  judging: "Re-judging the same evidence",
};

/**
 * How often a re-run changes the verdict, reported separately for research re-runs and judging
 * re-runs. This is consistency: a stable verdict can still be wrong.
 */
export function measureRerunStability(pairs: readonly RerunGradePair[]): RerunStabilityReport {
  const report = {} as RerunStabilityReport;
  for (const step of RERUN_STEPS) {
    const relations = zeroCounts(MEASURED_GRADE_RELATIONS);
    const stepPairs = pairs.filter((pair) => pair.step === step);
    for (const pair of stepPairs) relations[compareMeasuredGrades(pair.first, pair.rerun)] += 1;
    const changed = stepPairs.length - relations.same_grade;
    const words = RERUN_STEP_WORDS[step];
    report[step] = {
      step,
      pairs: stepPairs.length,
      relations,
      figures: {
        changed: measurementFigure(words + " changed the verdict", "consistency", changed, stepPairs.length),
        changed_abstained: measurementFigure("Of the changes: between a verdict and unresolvable", "consistency", relations.abstained, changed),
        changed_same_side: measurementFigure("Of the changes: same side, differing in degree", "consistency", relations.same_side, changed),
        changed_opposite_side: measurementFigure("Of the changes: to the opposite side", "consistency", relations.opposite_side, changed),
        changed_not_yet_due: measurementFigure("Of the changes: to or from not yet due", "consistency", relations.not_yet_due_differs, changed),
      },
    };
  }
  return report;
}

// ---------------------------------------------------------------------------------------------
// Agreement with known outcomes (accuracy)
// ---------------------------------------------------------------------------------------------

export type KnownOutcomeGraderKind = "independent" | "self";

export const KNOWN_OUTCOME_GRADER_KINDS: readonly KnownOutcomeGraderKind[] = ["independent", "self"] as const;

/** The fields of a known-outcome record (data/known-outcomes) that measurement reads. */
export interface MeasuredKnownOutcome {
  set: string;
  claim_id: string;
  claim_type: ClaimType;
  /** The published outcome mapped to opencred's scale. */
  grade: VerdictGrade;
  grader_kind: KnownOutcomeGraderKind;
  /** True when mapping the grader's marking to a grade was a judgement call. */
  judgement_call: boolean;
}

export interface MeasuredOpencredVerdict {
  claim_id: string;
  grade: VerdictGrade;
}

/**
 * How opencred's verdict relates to a known outcome. exact: the same grade. same_side and
 * opposite_side: both graded and different (mixed counts on both sides for same side and on neither
 * for opposite side). opencred_abstained: opencred unresolvable, the outcome graded.
 * grader_unresolvable: the outcome unresolvable, opencred graded. opencred_not_yet_due: opencred
 * held the claim as not yet due although the outcome is settled.
 */
export type KnownOutcomeRelation = "exact" | "same_side" | "opposite_side" | "opencred_abstained" | "grader_unresolvable" | "opencred_not_yet_due";

export const KNOWN_OUTCOME_RELATIONS: readonly KnownOutcomeRelation[] = [
  "exact",
  "same_side",
  "opposite_side",
  "opencred_abstained",
  "grader_unresolvable",
  "opencred_not_yet_due",
] as const;

/** Relates opencred's verdict to a settled known outcome; the outcome must not be not_yet_due. */
export function compareWithKnownOutcome(opencred: VerdictGrade, known: VerdictGrade): KnownOutcomeRelation {
  if (known === "not_yet_due") throw new Error("A not_yet_due known outcome cannot be compared");
  const relation = compareMeasuredGrades(opencred, known);
  if (relation === "same_grade") return "exact";
  if (relation === "not_yet_due_differs") return "opencred_not_yet_due";
  if (relation === "abstained") return opencred === "unresolvable" ? "opencred_abstained" : "grader_unresolvable";
  return relation;
}

export interface KnownOutcomeAgreementFigures {
  /** Settled known outcomes that have an opencred verdict. */
  compared: number;
  relations: Record<KnownOutcomeRelation, number>;
  figures: {
    exact: MeasurementFigure;
    same_side: MeasurementFigure;
    opposite_side: MeasurementFigure;
    abstained: MeasurementFigure;
  };
}

export interface KnownOutcomeSetAgreement {
  set: string;
  grader_kind: KnownOutcomeGraderKind;
  records: number;
  /** Outcomes not yet due, left out of every figure. */
  not_yet_due_excluded: number;
  /** Settled outcomes with no opencred verdict yet. */
  without_verdict: number;
  all: KnownOutcomeAgreementFigures;
  without_judgement_calls: KnownOutcomeAgreementFigures;
}

/** Per set, never pooled; independently graded and self-graded sets kept apart. */
export type KnownOutcomeAgreementReport = Record<KnownOutcomeGraderKind, KnownOutcomeSetAgreement[]>;

function groupKnownOutcomeSets<T extends Pick<MeasuredKnownOutcome, "set" | "grader_kind" | "claim_id">>(records: readonly T[]): Map<string, T[]> {
  const sets = new Map<string, T[]>();
  const claims = new Set<string>();
  for (const record of records) {
    if (!(KNOWN_OUTCOME_GRADER_KINDS as readonly string[]).includes(record.grader_kind)) throw new Error("Unknown grader kind on " + record.claim_id + ": " + record.grader_kind);
    if (claims.has(record.claim_id)) throw new Error("Claim appears twice in the known outcomes: " + record.claim_id);
    claims.add(record.claim_id);
    const set = sets.get(record.set) ?? [];
    if (set.length > 0 && set[0]!.grader_kind !== record.grader_kind) throw new Error("Set " + record.set + " mixes grader kinds");
    set.push(record);
    sets.set(record.set, set);
  }
  return new Map([...sets].sort(([a], [b]) => compareStrings(a, b)));
}

function knownOutcomeFigures(set: string, pairs: readonly [VerdictGrade, VerdictGrade][], qualifier: string): KnownOutcomeAgreementFigures {
  const relations = zeroCounts(KNOWN_OUTCOME_RELATIONS);
  for (const [opencred, known] of pairs) relations[compareWithKnownOutcome(opencred, known)] += 1;
  const compared = pairs.length;
  const bothGraded = pairs.filter(([opencred, known]) => isGradedVerdict(opencred) && isGradedVerdict(known)).length;
  const sameSide = bothGraded - relations.opposite_side;
  const prefix = "Set " + set + qualifier + ": ";
  return {
    compared,
    relations,
    figures: {
      exact: measurementFigure(prefix + "opencred's verdict matches the known outcome exactly", "accuracy", relations.exact, compared),
      same_side: measurementFigure(prefix + "where both give a verdict, same side as the known outcome (exact matches included)", "accuracy", sameSide, bothGraded),
      opposite_side: measurementFigure(prefix + "where both give a verdict, opposite side to the known outcome", "accuracy", relations.opposite_side, bothGraded),
      abstained: measurementFigure(prefix + "opencred found the evidence insufficient", "accuracy", relations.opencred_abstained, compared),
    },
  };
}

/**
 * Agreement between opencred's verdicts and published outcomes: the accuracy check. Reported per
 * set and never pooled, each figure with and without the records whose outcome mapping was a
 * judgement call, with self-graded sets kept apart from independently graded ones. Known outcomes
 * that are not yet due are left out. Only development-set records belong here: the sealed holdout
 * is scored elsewhere and only its totals are published.
 */
export function measureKnownOutcomeAgreement(
  knownOutcomes: readonly MeasuredKnownOutcome[],
  verdicts: readonly MeasuredOpencredVerdict[],
): KnownOutcomeAgreementReport {
  const verdictByClaim = new Map<string, VerdictGrade>();
  for (const verdict of verdicts) {
    if (verdictByClaim.has(verdict.claim_id)) throw new Error("Two opencred verdicts for claim " + verdict.claim_id);
    assertVerdictGrade(verdict.grade, "opencred verdict for " + verdict.claim_id);
    verdictByClaim.set(verdict.claim_id, verdict.grade);
  }
  const report: KnownOutcomeAgreementReport = { independent: [], self: [] };
  for (const [set, records] of groupKnownOutcomeSets(knownOutcomes)) {
    for (const record of records) assertVerdictGrade(record.grade, "known outcome for " + record.claim_id);
    const settled = records.filter((record) => record.grade !== "not_yet_due");
    const compared = settled.filter((record) => verdictByClaim.has(record.claim_id));
    const pair = (record: MeasuredKnownOutcome): [VerdictGrade, VerdictGrade] => [verdictByClaim.get(record.claim_id)!, record.grade];
    report[records[0]!.grader_kind].push({
      set,
      grader_kind: records[0]!.grader_kind,
      records: records.length,
      not_yet_due_excluded: records.length - settled.length,
      without_verdict: settled.length - compared.length,
      all: knownOutcomeFigures(set, compared.map(pair), ""),
      without_judgement_calls: knownOutcomeFigures(set, compared.filter((record) => !record.judgement_call).map(pair), ", judgement calls left out"),
    });
  }
  return report;
}

export interface KnownOutcomeSetComposition {
  set: string;
  grader_kind: KnownOutcomeGraderKind;
  records: number;
  claim_types: Partial<Record<ClaimType, number>>;
  grades: Record<VerdictGrade, number>;
  judgement_calls: number;
}

export type KnownOutcomeCompositionReport = Record<KnownOutcomeGraderKind, KnownOutcomeSetComposition[]>;

/** What a known-outcome set holds, per set, with self-graded sets kept apart. */
export function describeKnownOutcomeSets(knownOutcomes: readonly MeasuredKnownOutcome[]): KnownOutcomeCompositionReport {
  const report: KnownOutcomeCompositionReport = { independent: [], self: [] };
  for (const [set, records] of groupKnownOutcomeSets(knownOutcomes)) {
    const grades = zeroCounts(VERDICT_GRADES);
    const claimTypes: Partial<Record<ClaimType, number>> = {};
    for (const record of records) {
      assertVerdictGrade(record.grade, "known outcome for " + record.claim_id);
      grades[record.grade] += 1;
      claimTypes[record.claim_type] = (claimTypes[record.claim_type] ?? 0) + 1;
    }
    report[records[0]!.grader_kind].push({
      set,
      grader_kind: records[0]!.grader_kind,
      records: records.length,
      claim_types: claimTypes,
      grades,
      judgement_calls: records.filter((record) => record.judgement_call).length,
    });
  }
  return report;
}
