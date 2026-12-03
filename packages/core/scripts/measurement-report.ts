// Computes the figures on the public measurement page (web/src/app/measurement) from the records in
// data/ and writes them to web/src/data/measurement.json. Pure: no model calls, no network.
// Usage: bun packages/core/scripts/measurement-report.ts [output.json]
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import {
  describeKnownOutcomeSets,
  measureJudgeAgreement,
  measureKnownOutcomeAgreement,
  measureRerunStability,
  VERDICT_GRADES,
  type ClaimType,
  type JudgePanelGrades,
  type KnownOutcomeGraderKind,
  type MeasuredKnownOutcome,
  type VerdictGrade,
} from "../src/index.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
export const MEASUREMENT_REPORT_PATH = "web/src/data/measurement.json";

const DISAGREEMENT_NOTE = /^Judges disagree: judge A \(whose verdict stands\) said ([a-z_]+), judge B said ([a-z_]+)\. No tie-breaker is called; treat this verdict with extra caution\.( The red-team check then moved the verdict to unresolvable\.)?$/;
const JUDGE_B_FAILED_NOTE = /^Judge B could not judge this claim \([\s\S]*\); the verdict rests on judge A alone\.( The red-team check then moved the verdict to unresolvable\.)?$/;

/** The fields of an Etak-only claim record (data/etak/etak-claims.json.gz) that measurement reads. */
export interface EtakJudgeRecord {
  id: string;
  outcome: string;
  judges_disagree: boolean | null;
  disagreement_note: string | null;
}

interface EtakManifest {
  dataset: { repo: string; release: string; revision: string };
}

interface KnownOutcomeFile {
  meta: {
    built_on: string;
    sets: Record<string, { title: string; grader: string; grader_kind: KnownOutcomeGraderKind; grading_url: string }>;
    split: { development_records: number; holdout_records: number; holdout_canonical_sha256: string; holdout_composition: Record<string, number> };
  };
  records: {
    set: string;
    claim: { id: string; claim_type: ClaimType };
    known_outcome: { grade: VerdictGrade; grader_kind: KnownOutcomeGraderKind; judgement_call: boolean };
  }[];
}

function readJson<T>(path: string): T {
  const bytes = readFileSync(resolve(repoRoot, path));
  return JSON.parse((path.endsWith(".gz") ? gunzipSync(bytes) : bytes).toString("utf8")) as T;
}

function verdictGrade(value: string, claimId: string): VerdictGrade {
  if (!(VERDICT_GRADES as readonly string[]).includes(value)) throw new Error("Unknown grade " + JSON.stringify(value) + " for Etak claim " + claimId);
  return value as VerdictGrade;
}

export interface EtakJudgePanels {
  panels: JudgePanelGrades[];
  /** Claims with no record of their judges, by Etak outcome, sorted by outcome. */
  without_judge_record: Record<string, number>;
  /** Claims where the judges disagreed and Etak's published outcome is not judge A's grade (changed by a later check). */
  outcome_changed_after_judging: number;
}

/**
 * Etak had two judges per claim. judges_disagree is null for claims with no judging record, false
 * when both judges gave the same grade, and true when they differed, in which case the note names
 * both grades. Etak published judge A's grade, but later checks (such as its red-team check) could
 * change the outcome, so the panel takes grades from the note, never from the outcome. For agreeing
 * claims the outcome stands in for the shared grade: it only marks the panel as agreed. Where judge B
 * failed to run, the note says so and the claim has one judge.
 */
export function etakJudgePanels(claims: readonly EtakJudgeRecord[]): EtakJudgePanels {
  const result: EtakJudgePanels = { panels: [], without_judge_record: {}, outcome_changed_after_judging: 0 };
  for (const claim of claims) {
    const note = claim.disagreement_note;
    if (claim.judges_disagree === true) {
      const match = note?.match(DISAGREEMENT_NOTE);
      if (!match) throw new Error("Unreadable Etak disagreement note for " + claim.id);
      const judgeA = verdictGrade(match[1]!, claim.id);
      if (claim.outcome !== judgeA) result.outcome_changed_after_judging += 1;
      result.panels.push({ claim_id: claim.id, judgements: [{ judge: "judge A", grade: judgeA }, { judge: "judge B", grade: verdictGrade(match[2]!, claim.id) }] });
      continue;
    }
    if (claim.judges_disagree === false) {
      if (note) throw new Error("Unexpected Etak note on an agreeing claim " + claim.id);
      const grade = verdictGrade(claim.outcome, claim.id);
      result.panels.push({ claim_id: claim.id, judgements: [{ judge: "judge A", grade }, { judge: "judge B", grade }] });
      continue;
    }
    if (note === null) {
      result.without_judge_record[claim.outcome] = (result.without_judge_record[claim.outcome] ?? 0) + 1;
      continue;
    }
    if (!JUDGE_B_FAILED_NOTE.test(note)) throw new Error("Unexpected Etak note on " + claim.id);
    result.panels.push({ claim_id: claim.id, judgements: [{ judge: "judge A", grade: verdictGrade(claim.outcome, claim.id) }] });
  }
  result.without_judge_record = Object.fromEntries(Object.entries(result.without_judge_record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return result;
}

export function buildMeasurementReport() {
  const etakClaims = readJson<EtakJudgeRecord[]>("data/etak/etak-claims.json.gz");
  const { dataset } = readJson<EtakManifest>("data/etak/manifest.json");
  const etak = etakJudgePanels(etakClaims);
  const knownOutcomes = readJson<KnownOutcomeFile>("data/known-outcomes/development.json");
  const records: MeasuredKnownOutcome[] = knownOutcomes.records.map((record) => ({
    set: record.set,
    claim_id: record.claim.id,
    claim_type: record.claim.claim_type,
    grade: record.known_outcome.grade,
    grader_kind: record.known_outcome.grader_kind,
    judgement_call: record.known_outcome.judgement_call,
  }));
  const { meta } = knownOutcomes;

  return {
    $comment: "Generated by packages/core/scripts/measurement-report.ts from data/etak and data/known-outcomes/development.json. Do not edit by hand.",
    judge_agreement: {
      source: "Etak Labs dataset in data/etak: two judges per claim",
      dataset: { repo: dataset.repo, release: dataset.release, revision: dataset.revision },
      claims: etakClaims.length,
      without_judge_record: etak.without_judge_record,
      outcome_changed_after_judging: etak.outcome_changed_after_judging,
      ...measureJudgeAgreement(etak.panels),
    },
    rerun_stability: measureRerunStability([]),
    known_outcomes: {
      source: "data/known-outcomes/development.json",
      built_on: meta.built_on,
      development_records: records.length,
      opencred_verdicts: 0,
      sets: Object.fromEntries(Object.entries(meta.sets).map(([key, set]) => [key, { title: set.title, grader: set.grader, grading_url: set.grading_url }])),
      composition: describeKnownOutcomeSets(records),
      agreement: measureKnownOutcomeAgreement(records, []),
      holdout: {
        records: meta.split.holdout_records,
        canonical_sha256: meta.split.holdout_canonical_sha256,
        composition: meta.split.holdout_composition,
      },
    },
  };
}

if (import.meta.main) {
  const out = resolve(repoRoot, process.argv[2] ?? MEASUREMENT_REPORT_PATH);
  writeFileSync(out, JSON.stringify(buildMeasurementReport(), null, 2) + "\n");
}
