import { describe, expect, it } from "bun:test";
import {
  type Contribution,
  compareSpotCheckVerdicts,
  decidePublication,
  type ExtractedClaimInput,
  type EvidenceItemInput,
  groupSpotCheckResultsByContributor,
  intakeSpotCheckRerun,
  mixSpotCheckKnownAnswers,
  multiStepContributionIds,
  type PublicationJudgement,
  selectSpotChecks,
  type SpotCheckTask,
  spotCheckDraw,
  validateContribution,
  type VerdictGrade,
} from "../src/index.js";

const BASE = {
  model: "claude-opus-4-6",
  harness: { name: "claude-code", version: "2.1.0" },
  method_version: "mv_0123456789abcdef",
  submitted_at: "2026-12-03T00:00:00Z",
  check_results: { status: "passed" as const },
};

function claimInput(quote: string): ExtractedClaimInput {
  return {
    quote,
    said_on: null,
    claim_type: "prediction",
    proposition: "Restated: " + quote,
    due_date: null,
    stated_probability: null,
    hedging: null,
    topic: "space",
  };
}

function evidenceInput(url: string, quote = "The rocket launched on 13 November 2025."): EvidenceItemInput {
  return { url, publisher: "NASA", published_at: null, quote, note: "Launch date.", independence: "independent" };
}

function quoteCheck(verified: boolean) {
  return { verified, checker_version: "qc-1.0.0", fuzzy_similarity: null };
}

function extraction(id: string, contributor: string, quotes: string[], extra: Partial<Contribution> = {}, unverified: string[] = []): Contribution {
  return {
    ...BASE,
    id,
    contributor,
    kind: "extraction",
    payload: { person_id: "s_1", document_id: "d_1", intake_kind: "document_extraction", claims: quotes.map(claimInput) },
    check_results: { status: "passed", quote_checks: quotes.map((quote) => quoteCheck(!unverified.includes(quote))) },
    ...extra,
  } as Contribution;
}

function research(id: string, contributor: string, items: { url: string; verified?: boolean; hidden?: boolean }[], extra: Partial<Contribution> = {}): Contribution {
  return {
    ...BASE,
    id,
    contributor,
    kind: "research",
    payload: { claim_id: "c_1", criteria_id: "cr_1", evidence: items.map((item) => evidenceInput(item.url)) },
    check_results: {
      status: "passed",
      quote_checks: items.map((item) => quoteCheck(item.verified ?? true)),
      figure_checks: items.map((item) => ({ passed: !item.hidden, checker_version: "fc-1.0.0", unquoted_figures: item.hidden ? ["42"] : [], note_hidden: item.hidden ?? false })),
    },
    ...extra,
  } as Contribution;
}

function verdict(id: string, contributor: string, grade: VerdictGrade, claimId = "c_1", extra: Partial<Contribution> = {}): Contribution {
  return {
    ...BASE,
    id,
    contributor,
    kind: "verdict",
    payload: { claim_id: claimId, criteria_id: "cr_1", grade, on_time: null, rationale: "Per the pooled evidence.", evidence_used: [], evidence_basis: "none" },
    ...extra,
  } as Contribution;
}

const AUDITOR = { contributor_role: "auditor" as const, model: "gpt-5.5" };

function manyVerdicts(n: number, claimId = "c_1"): Contribution[] {
  return Array.from({ length: n }, (_, i) => verdict("ct_v" + String(i).padStart(4, "0"), "judge-" + i, "true", claimId));
}

function oppositeSplit() {
  const panel: PublicationJudgement[] = [
    { id: "j1", contributor: "a", model: "claude-opus-4-6", grade: "true" },
    { id: "j2", contributor: "b", model: "gpt-5.4", grade: "false" },
    { id: "j3", contributor: "c", model: "gemini-2.5-pro", grade: "true" },
  ];
  return decidePublication(panel);
}

describe("spotCheckDraw", () => {
  it("is deterministic, in [0, 1), and close to uniform", () => {
    expect(spotCheckDraw("seed", "ct_1")).toBe(spotCheckDraw("seed", "ct_1"));
    expect(spotCheckDraw("seed", "ct_1")).not.toBe(spotCheckDraw("other", "ct_1"));
    const draws = Array.from({ length: 20000 }, (_, i) => spotCheckDraw("2026-12", "ct_" + i));
    for (const d of draws) {
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThan(1);
    }
    const mean = draws.reduce((s, d) => s + d, 0) / draws.length;
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.01);
    const below = draws.filter((d) => d < 0.1).length / draws.length;
    expect(Math.abs(below - 0.1)).toBeLessThan(0.01);
  });
});

describe("selectSpotChecks", () => {
  it("draws each kind at its own rate", () => {
    const contributions = manyVerdicts(2000);
    const list = selectSpotChecks(contributions, { seed: "s", rates: { verdict: 0.2 } });
    expect(list.counts.verdict.eligible).toBe(2000);
    expect(list.counts.verdict.selected).toBeGreaterThan(340);
    expect(list.counts.verdict.selected).toBeLessThan(460);
    expect(list.params.rates).toEqual({ extraction: 0.05, research: 0.05, verdict: 0.2 });
    expect(list.params.multi_step_rates).toEqual({ extraction: 0.25, research: 0.25, verdict: 0.25 });

    expect(selectSpotChecks(contributions, { seed: "s", rates: { verdict: 0 } }).counts.verdict.selected).toBe(0);
    expect(selectSpotChecks(contributions, { seed: "s", rates: { verdict: 1 } }).counts.verdict.selected).toBe(2000);
  });

  it("is reproducible, ignores input order, and changes with the seed", () => {
    const contributions = manyVerdicts(300);
    const a = selectSpotChecks(contributions, { seed: "s", rates: { verdict: 0.3 } });
    const b = selectSpotChecks([...contributions].reverse(), { seed: "s", rates: { verdict: 0.3 } });
    const c = selectSpotChecks(contributions, { seed: "t", rates: { verdict: 0.3 } });
    expect(b).toEqual(a);
    expect(c.tasks[0]!.contribution_ids).not.toEqual(a.tasks[0]!.contribution_ids);
  });

  it("keeps a contribution's draw when other contributions arrive", () => {
    const first = manyVerdicts(200);
    const later = manyVerdicts(400).slice(200);
    const before = selectSpotChecks(first, { seed: "s", rates: { verdict: 0.25 } }).tasks[0]!.contribution_ids;
    const after = selectSpotChecks([...first, ...later], { seed: "s", rates: { verdict: 0.25 } }).tasks[0]!.contribution_ids;
    expect(after.filter((id) => first.some((c) => c.id === id))).toEqual(before);
  });

  it("always selects research and verdicts on claims published on an opposite-side split", () => {
    const split = oppositeSplit();
    expect(split).toMatchObject({ status: "published", grade: "true", basis: "median", split: "opposite_sides", spot_check: true });
    const wider = decidePublication([
      { id: "j1", contributor: "a", model: "claude-opus-4-6", grade: "true" },
      { id: "j2", contributor: "b", model: "gpt-5.4", grade: "mixed" },
      { id: "j3", contributor: "c", model: "gemini-2.5-pro", grade: "true" },
    ]);
    expect(wider).toMatchObject({ status: "published", grade: "true", basis: "median", split: null, spot_check: false });
    const contributions = [
      verdict("ct_1", "a", "true", "c_split"),
      verdict("ct_2", "b", "false", "c_split"),
      research("ct_3", "r", [{ url: "https://a.example/x" }], { payload: { claim_id: "c_split", criteria_id: "cr_1", evidence: [evidenceInput("https://a.example/x")] } } as Partial<Contribution>),
      verdict("ct_4", "a", "true", "c_wide"),
      verdict("ct_5", "a", "true", "c_other"),
    ];
    const list = selectSpotChecks(contributions, {
      seed: "s",
      rates: { extraction: 0, research: 0, verdict: 0 },
      publication_decisions: [
        { claim_id: "c_split", decision: split },
        { claim_id: "c_wide", decision: wider },
      ],
    });
    expect(list.opposite_split_claim_ids).toEqual(["c_split"]);
    expect(list.tasks).toEqual([
      { id: "research:c_split:cr_1", kind: "research", claim_id: "c_split", criteria_id: "cr_1", contribution_ids: ["ct_3"], reasons: ["opposite_split"] },
      { id: "verdict:c_split:cr_1", kind: "verdict", claim_id: "c_split", criteria_id: "cr_1", contribution_ids: ["ct_1", "ct_2"], reasons: ["opposite_split"] },
    ]);
  });

  it("merges reasons and groups contributions by target, extraction tasks first", () => {
    const contributions = [verdict("ct_2", "b", "false"), verdict("ct_1", "a", "true"), extraction("ct_9", "x", ["Quote one."])];
    const list = selectSpotChecks(contributions, {
      seed: "s",
      rates: { extraction: 1, research: 1, verdict: 1 },
      publication_decisions: [{ claim_id: "c_1", decision: oppositeSplit() }],
    });
    expect(list.tasks.map((t) => [t.id, t.contribution_ids, t.reasons])).toEqual([
      ["extraction:s_1:d_1", ["ct_9"], ["random"]],
      ["verdict:c_1:cr_1", ["ct_1", "ct_2"], ["random", "opposite_split"]],
    ]);
  });

  it("skips auditors, failed contributions, single submissions and other kinds", () => {
    const single = extraction("ct_s", "x", ["Quote."]);
    (single as { payload: { intake_kind: string } }).payload.intake_kind = "single_submission";
    const contributions = [
      verdict("ct_a", "etak", "true", "c_1", AUDITOR),
      verdict("ct_f", "f", "true", "c_1", { check_results: { status: "failed" } }),
      single,
      { ...BASE, id: "ct_cr", contributor: "w", kind: "criteria_review", payload: { claim_id: "c_1", criteria_id: "cr_1", decision: "accept", notes: "" } } as Contribution,
      verdict("ct_ok", "ok", "true"),
    ];
    const list = selectSpotChecks(contributions, { seed: "s", rates: { extraction: 1, research: 1, verdict: 1 } });
    expect(list.counts).toEqual({ extraction: { eligible: 0, selected: 0 }, research: { eligible: 0, selected: 0 }, verdict: { eligible: 1, selected: 1 } });
    expect(list.tasks.flatMap((t) => t.contribution_ids)).toEqual(["ct_ok"]);
  });

  it("draws work at the raised rate when its contributor did more than one step on the claim", () => {
    const claims = Array.from({ length: 2000 }, (_, i) => ({ id: "c_" + i, document_id: "d_" + i }));
    const contributions = claims.flatMap((claim, i) => [
      // Even claims: one contributor researched and judged. Odd claims: two different contributors.
      research("ct_r" + i, "solo-" + i, [{ url: "https://example.com/" + i }], { payload: { claim_id: claim.id, criteria_id: "cr_1", evidence: [evidenceInput("https://example.com/" + i)] } } as Partial<Contribution>),
      verdict("ct_v" + i, i % 2 === 0 ? "solo-" + i : "judge-" + i, "true", claim.id),
    ]);
    const multi = multiStepContributionIds(contributions, claims);
    expect(multi.size).toBe(2000);
    expect(multi.has("ct_v0") && multi.has("ct_r0") && !multi.has("ct_v1") && !multi.has("ct_r1")).toBe(true);

    const list = selectSpotChecks(contributions, { seed: "s", claims });
    const selected = new Map(list.tasks.flatMap((task) => task.contribution_ids.map((id) => [id, task.reasons] as const)));
    const rate = (ids: string[]) => ids.filter((id) => selected.has(id)).length / ids.length;
    const even = claims.filter((_, i) => i % 2 === 0).map((_, i) => "ct_v" + i * 2);
    const odd = claims.filter((_, i) => i % 2 === 1).map((_, i) => "ct_v" + (i * 2 + 1));
    expect(Math.abs(rate(even) - 0.25)).toBeLessThan(0.05);
    expect(Math.abs(rate(odd) - 0.05)).toBeLessThan(0.03);
    expect(list.tasks.some((task) => task.reasons.includes("multi_step"))).toBe(true);
    expect([...selected].every(([id, reasons]) => !reasons.includes("multi_step") || multi.has(id))).toBe(true);

    // The raised rate only adds: everything the base rate selects is still selected, and without claims only the base rate applies.
    const base = selectSpotChecks(contributions, { seed: "s" });
    const baseIds = base.tasks.flatMap((task) => task.contribution_ids);
    expect(baseIds.every((id) => selected.has(id))).toBe(true);
    expect(base.tasks.some((task) => task.reasons.includes("multi_step"))).toBe(false);
    expect(selectSpotChecks(contributions, { seed: "s", claims, multi_step_rates: { research: 0.05, verdict: 0.05 } }).tasks.flatMap((t) => t.contribution_ids)).toEqual(baseIds);
  });

  it("rejects rates outside [0, 1] and duplicate ids", () => {
    expect(() => selectSpotChecks([], { seed: "s", rates: { research: 1.5 } })).toThrow(RangeError);
    expect(() => selectSpotChecks([], { seed: "s", rates: { verdict: Number.NaN } })).toThrow(RangeError);
    expect(() => selectSpotChecks([verdict("ct_1", "a", "true"), verdict("ct_1", "b", "true")], { seed: "s" })).toThrow("Duplicate contribution id");
  });
});

function taskFor(contributions: Contribution[]): SpotCheckTask {
  const list = selectSpotChecks(contributions, { seed: "s", rates: { extraction: 1, research: 1, verdict: 1 } });
  expect(list.tasks).toHaveLength(1);
  return list.tasks[0]!;
}

describe("intakeSpotCheckRerun", () => {
  it("compares extractions by normalised quote, exact matches first, then containment", () => {
    const original = extraction("ct_1", "alice", ["\u201cWe will land on Mars by 2030.\u201d", "revenue will double next year", "Only the original saw this."]);
    const rerun = extraction("ct_a", "etak", ["We will land on Mars by 2030.", "We think revenue will double next year, roughly.", "Only the auditor saw this."], AUDITOR);
    const [result] = intakeSpotCheckRerun(taskFor([original]), [original], rerun);
    expect(result).toMatchObject({
      kind: "extraction",
      task_id: "extraction:s_1:d_1",
      original_contribution_id: "ct_1",
      original_contributor: "alice",
      auditor: "etak",
      auditor_model: "gpt-5.5",
      extraction: { matched: 2, missed_by_original: ["Only the auditor saw this."], missed_by_auditor: ["Only the original saw this."], failed_checks: [] },
    });
  });

  it("leaves quotes that failed the quote check out of the extraction comparison", () => {
    const original = extraction("ct_1", "alice", ["Shared claim.", "Invented quote."], {}, ["Invented quote."]);
    const rerun = extraction("ct_a", "etak", ["Shared claim.", "Invented quote.", "Misquoted claim."], AUDITOR, ["Misquoted claim."]);
    const [result] = intakeSpotCheckRerun(taskFor([original]), [original], rerun);
    if (result?.kind !== "extraction") throw new Error("expected an extraction result");
    expect(result.extraction).toEqual({ matched: 1, missed_by_original: ["Invented quote."], missed_by_auditor: [], failed_checks: ["Invented quote."] });
  });

  it("reports original evidence that failed checks and verified evidence the original missed", () => {
    const original = research("ct_1", "bob", [
      { url: "https://a.example/ok" },
      { url: "https://a.example/bad-quote", verified: false },
      { url: "https://a.example/hidden-note", hidden: true },
    ]);
    const rerun = research("ct_a", "etak", [
      { url: "https://a.example/ok" },
      { url: "https://b.example/new" },
      { url: "https://b.example/unverified", verified: false },
    ], AUDITOR);
    const [result] = intakeSpotCheckRerun(taskFor([original]), [original], rerun);
    if (result?.kind !== "research") throw new Error("expected a research result");
    expect(result.research.original_items).toBe(3);
    expect(result.research.failed_checks.map((f) => [f.url, f.quote_verified, f.note_hidden])).toEqual([
      ["https://a.example/bad-quote", false, false],
      ["https://a.example/hidden-note", true, true],
    ]);
    expect(result.research.missed_by_original.map((m) => m.url)).toEqual(["https://b.example/new"]);
  });

  it("treats evidence with no quote check as unverified", () => {
    const original = research("ct_1", "bob", [{ url: "https://a.example/ok" }]);
    (original.check_results as { quote_checks?: unknown }).quote_checks = undefined;
    const rerun = research("ct_a", "etak", [], AUDITOR);
    const [result] = intakeSpotCheckRerun(taskFor([original]), [original], rerun);
    if (result?.kind !== "research") throw new Error("expected a research result");
    expect(result.research.failed_checks).toHaveLength(1);
    expect(result.research.failed_checks[0]!.quote_verified).toBe(false);
  });

  it("compares each judge's verdict with the auditor's", () => {
    const originals = [verdict("ct_1", "a", "true"), verdict("ct_2", "b", "mostly_true"), verdict("ct_3", "c", "false"), verdict("ct_4", "d", "unresolvable")];
    const rerun = verdict("ct_a", "etak", "true", "c_1", AUDITOR);
    const results = intakeSpotCheckRerun(taskFor(originals), originals, rerun);
    expect(results.map((r) => (r.kind === "verdict" ? [r.original_contribution_id, r.verdict.agreement, r.verdict.grade_distance] : null))).toEqual([
      ["ct_1", "same_grade", 0],
      ["ct_2", "same_side", 1],
      ["ct_3", "opposite_side", 4],
      ["ct_4", "abstention_differs", null],
    ]);
  });

  it("refuses re-runs that are not from an auditor, failed, or redo another target, and missing originals", () => {
    const original = verdict("ct_1", "a", "true");
    const task = taskFor([original]);
    expect(() => intakeSpotCheckRerun(task, [original], verdict("ct_x", "x", "true"))).toThrow("not from an auditor");
    expect(() => intakeSpotCheckRerun(task, [original], verdict("ct_x", "etak", "true", "c_1", { ...AUDITOR, check_results: { status: "failed" } }))).toThrow("failed its checks");
    expect(() => intakeSpotCheckRerun(task, [original], verdict("ct_x", "etak", "true", "c_2", AUDITOR))).toThrow("does not redo task");
    expect(() => intakeSpotCheckRerun(task, [original], research("ct_x", "etak", [], AUDITOR))).toThrow("does not redo task");
    expect(() => intakeSpotCheckRerun(task, [], verdict("ct_x", "etak", "true", "c_1", AUDITOR))).toThrow("was not supplied");
  });
});

describe("compareSpotCheckVerdicts", () => {
  it("uses the publication rule's sides, with mixed on neither side", () => {
    const cases: [VerdictGrade, VerdictGrade, string, number | null][] = [
      ["mixed", "mixed", "same_grade", 0],
      ["true", "mixed", "same_side", 2],
      ["mixed", "false", "same_side", 2],
      ["mostly_true", "mostly_false", "opposite_side", 2],
      ["false", "true", "opposite_side", 4],
      ["unresolvable", "unresolvable", "same_grade", null],
      ["not_yet_due", "unresolvable", "abstention_differs", null],
      ["true", "not_yet_due", "abstention_differs", null],
    ];
    for (const [a, b, agreement, distance] of cases) {
      expect(compareSpotCheckVerdicts(a, b)).toEqual({ original_grade: a, reference_grade: b, agreement: agreement as never, grade_distance: distance });
    }
  });
});

describe("groupSpotCheckResultsByContributor", () => {
  it("groups results per original contributor in a stable order", () => {
    const originals = [verdict("ct_2", "zed", "true"), verdict("ct_1", "amy", "false"), verdict("ct_3", "amy", "true", "c_2")];
    const results = [
      ...intakeSpotCheckRerun(taskFor([originals[2]!]), originals, verdict("ct_b", "etak", "false", "c_2", AUDITOR)),
      ...intakeSpotCheckRerun(taskFor(originals.slice(0, 2)), originals, verdict("ct_a", "etak", "true", "c_1", AUDITOR)),
    ];
    const records = groupSpotCheckResultsByContributor(results);
    expect(records.map((r) => [r.contributor, r.results.map((x) => x.original_contribution_id)])).toEqual([
      ["amy", ["ct_1", "ct_3"]],
      ["zed", ["ct_2"]],
    ]);
  });
});

describe("contributor_role schema support", () => {
  it("accepts auditor and contributor roles, defaults to absent, and rejects others", () => {
    expect(validateContribution(verdict("ct_1", "a", "true")).valid).toBe(true);
    expect(validateContribution(verdict("ct_1", "etak", "true", "c_1", AUDITOR)).valid).toBe(true);
    expect(validateContribution(verdict("ct_1", "a", "true", "c_1", { contributor_role: "contributor" })).valid).toBe(true);
    expect(validateContribution(verdict("ct_1", "a", "true", "c_1", { contributor_role: "admin" } as never)).valid).toBe(false);
    for (const c of [extraction("ct_1", "a", ["Quote number one."]), research("ct_2", "b", [{ url: "https://a.example/" }])]) {
      expect(validateContribution(c).valid).toBe(true);
    }
  });
});

describe("mixSpotCheckKnownAnswers", () => {
  const assignment = ["c_1", "c_2", "c_3", "c_4", "c_5"];

  it("only reorders the assignment, reproducibly, when no known-answer claims exist", () => {
    const mixed = mixSpotCheckKnownAnswers(assignment, [], { seed: "s", rate: 0.2 });
    expect([...mixed].sort()).toEqual(assignment);
    expect(mixSpotCheckKnownAnswers([...assignment].reverse(), [], { seed: "s", rate: 0.2 })).toEqual(mixed);
  });

  it("adds ceil(rate * claims) known-answer claims, capped by the supply", () => {
    const known = ["k_1", "k_2", "k_3"].map((claim_id) => ({ claim_id, expected_grade: "true" as const }));
    const mixed = mixSpotCheckKnownAnswers(assignment, known, { seed: "s", rate: 0.3 });
    expect(mixed).toHaveLength(7);
    expect(mixed.filter((id) => id.startsWith("k_"))).toHaveLength(2);
    expect(mixSpotCheckKnownAnswers(assignment, known, { seed: "s", rate: 1 })).toHaveLength(8);
    expect(mixSpotCheckKnownAnswers(assignment, known, { seed: "s", rate: 0 })).toHaveLength(5);
  });

  it("rejects bad rates and overlapping or duplicate claims", () => {
    expect(() => mixSpotCheckKnownAnswers(assignment, [], { seed: "s", rate: 2 })).toThrow(RangeError);
    expect(() => mixSpotCheckKnownAnswers(["c_1", "c_1"], [], { seed: "s", rate: 0 })).toThrow("Duplicate");
    expect(() => mixSpotCheckKnownAnswers(assignment, [{ claim_id: "c_1", expected_grade: "true" }], { seed: "s", rate: 1 })).toThrow("already in the assignment");
  });
});
