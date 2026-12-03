import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { buildMeasurementReport, etakJudgePanels, MEASUREMENT_REPORT_PATH, type EtakJudgeRecord } from "../scripts/measurement-report.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

const NOTE_TAIL = " No tie-breaker is called; treat this verdict with extra caution.";

function claim(id: string, outcome: string, judges_disagree: boolean | null, disagreement_note: string | null = null): EtakJudgeRecord {
  return { id, outcome, judges_disagree, disagreement_note };
}

describe("measurement report (web/src/data/measurement.json)", () => {
  it("matches what the script computes from data/", () => {
    const committed = JSON.parse(readFileSync(resolve(repoRoot, MEASUREMENT_REPORT_PATH), "utf8"));
    expect(committed).toEqual(JSON.parse(JSON.stringify(buildMeasurementReport())));
  });

  it("accounts for every Etak claim and reports no accuracy before opencred has verdicts", () => {
    const report = buildMeasurementReport();
    const judges = report.judge_agreement;
    const withoutRecord = Object.values(judges.without_judge_record).reduce((a, b) => a + b, 0);
    expect(judges.panels + judges.single_judge + withoutRecord).toBe(judges.claims);
    const etak = JSON.parse(gunzipSync(readFileSync(resolve(repoRoot, "data/etak/etak-claims.json.gz"))).toString("utf8")) as EtakJudgeRecord[];
    expect(judges.panels - judges.outcomes.agreed).toBe(etak.filter((c) => c.judges_disagree === true).length);
    expect(judges.outcomes.agreed).toBe(etak.filter((c) => c.judges_disagree === false).length);
    expect(report.known_outcomes.opencred_verdicts).toBe(0);
    for (const set of [...report.known_outcomes.agreement.independent, ...report.known_outcomes.agreement.self]) expect(set.all.compared).toBe(0);
  });
});

describe("etakJudgePanels", () => {
  it("reads both judges from the note, never from the published outcome", () => {
    const result = etakJudgePanels([
      claim("c1", "true", false),
      claim("c2", "mostly_true", true, "Judges disagree: judge A (whose verdict stands) said mostly_true, judge B said unresolvable." + NOTE_TAIL),
      claim("c3", "unresolvable", true, "Judges disagree: judge A (whose verdict stands) said true, judge B said mostly_true." + NOTE_TAIL + " The red-team check then moved the verdict to unresolvable."),
      claim("c4", "false", null, "Judge B could not judge this claim (judge_b:c4: HTTP 401: {}); the verdict rests on judge A alone."),
      claim("c5", "not_checkable", null),
      claim("c6", "not_researched", null),
      claim("c7", "not_checkable", null),
    ]);
    expect(result.panels.map((p) => p.judgements.map((j) => j.grade))).toEqual([["true", "true"], ["mostly_true", "unresolvable"], ["true", "mostly_true"], ["false"]]);
    expect(result.without_judge_record).toEqual({ not_checkable: 2, not_researched: 1 });
    expect(result.outcome_changed_after_judging).toBe(1);
  });

  it("refuses notes it cannot read and notes where none belong", () => {
    expect(() => etakJudgePanels([claim("c1", "true", true, "Judges disagree somehow.")])).toThrow("Unreadable");
    expect(() => etakJudgePanels([claim("c1", "true", false, "Judges agree.")])).toThrow("agreeing claim");
    expect(() => etakJudgePanels([claim("c1", "true", null, "Something else happened.")])).toThrow("Unexpected Etak note");
    expect(() => etakJudgePanels([claim("c1", "not_checkable", false)])).toThrow("Unknown grade");
  });
});
