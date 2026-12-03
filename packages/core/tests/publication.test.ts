import { describe, expect, it } from "bun:test";
import {
  type Claim,
  decidePublication,
  publicationLabel,
  decideVerdictChange,
  type EvidenceItem,
  modelFamilyOf,
  newVerdictEvidenceIds,
  type PublicationDecision,
  type PublicationJudgement,
  type PublishedVerdictState,
  type RecomputableClaim,
  recomputePersonScores,
  scoreTrackRecord,
  validateVerdictChange,
  type VerdictChangeEvidence,
  type VerdictChangeJudgement,
  type VerdictGrade,
} from "../src/index.js";

const PANEL_MODELS = ["claude-opus-4-6", "gpt-5.4", "gemini-2.5-pro", "claude-sonnet-4-6", "gpt-5.5", "grok-4"];

function panel(...grades: VerdictGrade[]): PublicationJudgement[] {
  return grades.map((grade, i) => ({ id: "ct_" + i, contributor: "judge-" + i, model: PANEL_MODELS[i % PANEL_MODELS.length]!, grade }));
}

function published(decision: PublicationDecision) {
  if (decision.status !== "published") throw new Error("expected published, got " + decision.status);
  return decision;
}

function split(decision: PublicationDecision) {
  const d = published(decision);
  if (d.basis !== "split") throw new Error("expected a split, got " + d.basis);
  expect(d.grade).toBe("mixed");
  expect(d.shown_alongside).not.toContain("mixed");
  expect(d.shown_alongside.length).toBeGreaterThan(0);
  return d;
}

describe("modelFamilyOf", () => {
  it("maps model ids to the lab that trained them, with or without a provider prefix", () => {
    const cases: [string, string | null][] = [
      ["claude-opus-4-6", "anthropic"],
      ["anthropic/claude-opus-5-5", "anthropic"],
      ["bedrock/anthropic.claude-3-5-sonnet", "anthropic"],
      ["Claude-Haiku-5-5", "anthropic"],
      ["gpt-5.4", "openai"],
      ["openai/gpt-6.2-sol", "openai"],
      ["o3", "openai"],
      ["o4-mini", "openai"],
      ["gemini-2.5-pro", "google"],
      ["google/gemini-4-carbon", "google"],
      ["grok-4.7", "xai"],
      ["meta-llama/llama-4-maverick", "meta"],
      ["deepseek-v4-pro", "deepseek"],
      ["qwen/qwen3.8-max", "alibaba"],
      ["moonshotai/kimi-k3.1-pro", "moonshot"],
      ["zai/glm-5.3", "zhipu"],
      ["mistral-large-3", "mistral"],
      ["openai/some-new-model", "openai"],
      ["my-finetune-7b", null],
      ["openrouter/unknown-model", null],
    ];
    for (const [model, family] of cases) expect([model, modelFamilyOf(model)]).toEqual([model, family]);
  });

  it("puts two models of the same lab in one family", () => {
    expect(modelFamilyOf("claude-opus-4-6")).toBe(modelFamilyOf("claude-sonnet-4-6")!);
    expect(modelFamilyOf("gpt-5.4")).toBe(modelFamilyOf("o3")!);
  });
});

describe("decidePublication: the five cases", () => {
  it("publishes identical committed verdicts", () => {
    const d = published(decidePublication(panel("mostly_true", "mostly_true", "mostly_true")));
    expect(d.basis).toBe("unanimous");
    expect(d.grade).toBe("mostly_true");
    expect(d.shown_alongside).toEqual([]);
    expect(d.insufficient_evidence_note).toBeNull();
    expect(d.supporting_judgement_ids).toEqual(["ct_0", "ct_1", "ct_2"]);
  });

  it("publishes the grade nearer mixed when same-side verdicts differ by a grade, and shows the others", () => {
    const trueSide = published(decidePublication(panel("true", "mostly_true", "true")));
    expect(trueSide.basis).toBe("adjacent_grades");
    expect(trueSide.grade).toBe("mostly_true");
    expect(trueSide.shown_alongside).toEqual(["true"]);
    expect(trueSide.supporting_judgement_ids).toEqual(["ct_1"]);

    const falseSide = published(decidePublication(panel("false", "false", "mostly_false")));
    expect(falseSide.grade).toBe("mostly_false");
    expect(falseSide.shown_alongside).toEqual(["false"]);
  });

  it("treats mixed as on both sides for the same-side test", () => {
    const up = published(decidePublication(panel("mostly_true", "mixed", "mostly_true")));
    expect(up.basis).toBe("adjacent_grades");
    expect(up.grade).toBe("mixed");
    expect(up.shown_alongside).toEqual(["mostly_true"]);

    const down = published(decidePublication(panel("mixed", "mostly_false", "mixed")));
    expect(down.grade).toBe("mixed");
    expect(down.shown_alongside).toEqual(["mostly_false"]);

    expect(published(decidePublication(panel("mixed", "mixed", "mixed"))).basis).toBe("unanimous");
  });

  it("publishes with an 'n of m' note when some judges abstain and the rest agree", () => {
    const agree = published(decidePublication(panel("true", "unresolvable", "true")));
    expect(agree.grade).toBe("true");
    expect(agree.abstained).toBe(1);
    expect(agree.insufficient_evidence_note).toBe("1 of 3 judges found the evidence insufficient");

    const adjacent = published(decidePublication(panel("unresolvable", "false", "mostly_false", "unresolvable")));
    expect(adjacent.grade).toBe("mostly_false");
    expect(adjacent.shown_alongside).toEqual(["false"]);
    expect(adjacent.insufficient_evidence_note).toBe("2 of 4 judges found the evidence insufficient");

    const single = published(decidePublication(panel("unresolvable", "mostly_true", "unresolvable")));
    expect(single.grade).toBe("mostly_true");
    expect(single.basis).toBe("unanimous");
    expect(single.insufficient_evidence_note).toBe("2 of 3 judges found the evidence insufficient");
  });

  it("publishes opposite-side verdicts as mixed, requests more judges and flags a spot check", () => {
    for (const grades of [
      ["true", "false", "true"],
      ["mostly_true", "mostly_false", "mostly_true"],
      ["mostly_true", "mixed", "mostly_false"],
      ["true", "unresolvable", "mostly_false"],
    ] as VerdictGrade[][]) {
      const d = split(decidePublication(panel(...grades)));
      expect(d.split).toBe("opposite_sides");
      expect(d.request_more_judges).toBe(3);
      expect(d.spot_check).toBe(true);
    }
    expect(split(decidePublication(panel("true", "false", "true"), { extra_judges_on_split: 2 })).request_more_judges).toBe(2);
  });

  it("publishes unresolvable when every judge abstains", () => {
    const d = published(decidePublication(panel("unresolvable", "unresolvable", "unresolvable")));
    expect(d.basis).toBe("all_abstained");
    expect(d.grade).toBe("unresolvable");
    expect(d.abstained).toBe(3);
    expect(d.insufficient_evidence_note).toBeNull();
    expect(d.supporting_judgement_ids).toEqual(["ct_0", "ct_1", "ct_2"]);
  });
});

describe("decidePublication: open choices", () => {
  it("publishes same-side verdicts two grades apart as mixed and asks for more judges, without a spot check", () => {
    for (const grades of [
      ["true", "mixed", "true"],
      ["true", "mostly_true", "mixed"],
      ["mixed", "false", "unresolvable"],
    ] as VerdictGrade[][]) {
      const d = split(decidePublication(panel(...grades)));
      expect(d.split).toBe("beyond_one_grade");
      expect(d.request_more_judges).toBe(3);
      expect(d.spot_check).toBe(false);
    }
  });

  it("does not publish while any judge finds the claim not yet due", () => {
    for (const grades of [
      ["not_yet_due", "not_yet_due", "not_yet_due"],
      ["true", "true", "not_yet_due"],
      ["unresolvable", "not_yet_due", "unresolvable"],
    ] as VerdictGrade[][]) {
      const d = decidePublication(panel(...grades));
      expect(d.status).toBe("not_yet_due");
      if (d.status === "not_yet_due") expect(d.not_yet_due).toBe(grades.filter((g) => g === "not_yet_due").length);
    }
  });

  it("ignores input order", () => {
    const judgements = panel("true", "unresolvable", "mostly_true", "true");
    expect(decidePublication([...judgements].reverse())).toEqual(decidePublication(judgements));
  });
});

describe("decidePublication: first verdict, label, and optional gates", () => {
  it("publishes on the first verdict, labelled with its judges and model diversity", () => {
    const d = decidePublication([{ id: "ct_a", contributor: "alice", model: "claude-opus-4-6", grade: "mostly_true" }]);
    expect(d.status).toBe("published");
    if (d.status !== "published") return;
    expect(d.grade).toBe("mostly_true");
    expect(d.params).toEqual({ min_judges: 1, min_families: 0, extra_judges_on_split: 3 });
    expect(d.label).toEqual({
      verdicts: 1,
      contributors: 1,
      model_families: ["anthropic"],
      verdicts_without_known_family: 0,
      text: "1 verdict from 1 contributor, 1 model family (anthropic)",
    });
  });

  it("records the model family without requiring one", () => {
    const d = decidePublication([{ id: "ct_b", contributor: "b", model: "my-finetune-7b", grade: "true" }]);
    expect(d.status).toBe("published");
    expect(d.families).toEqual([]);
    expect(d.unknown_family_models).toEqual(["my-finetune-7b"]);
    expect(d.label.text).toBe("1 verdict from 1 contributor, model family not recognised");
    expect(d.label.verdicts_without_known_family).toBe(1);
  });

  it("counts judges by model, so one contributor may run several models on a claim", () => {
    const d = decidePublication([
      { id: "ct_a", contributor: "alice", model: "claude-opus-4-6", grade: "true" },
      { id: "ct_b", contributor: "alice", model: "gpt-5.4", grade: "true" },
      { id: "ct_c", contributor: "bob", model: "claude-opus-4-6", grade: "true" },
    ]);
    expect(d.status).toBe("published");
    expect(d.judges).toBe(3);
    expect(d.contributors).toBe(2);
    expect(d.label.text).toBe("3 verdicts from 2 contributors, 2 model families (anthropic, openai)");
    expect(publicationLabel([]).text).toBe("no verdicts yet");
  });

  it("is not ready with no verdicts", () => {
    const empty = decidePublication([]);
    expect(empty.status).toBe("not_ready");
    if (empty.status === "not_ready") expect(empty.missing).toEqual(["needs 1 more judge (has 0 of 1)"]);
  });

  it("still takes minimum judge and family counts as parameters", () => {
    const two = decidePublication(panel("true", "true"), { min_judges: 3 });
    expect(two.status).toBe("not_ready");
    if (two.status === "not_ready") expect(two.missing).toEqual(["needs 1 more judge (has 2 of 3)"]);
    const sameLab: PublicationJudgement[] = ["claude-opus-4-6", "claude-sonnet-4-6"].map((model, i) => ({ id: "ct_" + i, contributor: "judge-" + i, model, grade: "true" }));
    const oneFamily = decidePublication(sameLab, { min_families: 2 });
    expect(oneFamily.status).toBe("not_ready");
    if (oneFamily.status === "not_ready") expect(oneFamily.missing).toEqual(["needs judges from 1 more model family (has anthropic)"]);
    const three = panel("true", "true", "true");
    const d = decidePublication(three, { min_judges: 5, min_families: 4 });
    expect(d.status).toBe("not_ready");
    if (d.status === "not_ready") {
      expect(d.missing_judges).toBe(2);
      expect(d.params).toEqual({ min_judges: 5, min_families: 4, extra_judges_on_split: 3 });
    }
  });

  it("rejects duplicate judgement ids, the same contributor and model judging twice, and bad parameters", () => {
    const [a] = panel("true");
    expect(() => decidePublication([a!, { ...a!, contributor: "other" }])).toThrow("Duplicate judgement id");
    expect(() => decidePublication([a!, { ...a!, id: "ct_other" }])).toThrow("judged the claim twice with the same model");
    expect(() => decidePublication([], { min_judges: -1 })).toThrow(RangeError);
    expect(() => decidePublication([], { min_families: 1.5 })).toThrow(RangeError);
  });
});

const VERIFIED = { verified: true, checker_version: "qc-1.0.0", fuzzy_similarity: 1 };

function evidence(id: string, url: string, published_at: EvidenceItem["published_at"] = null, verified = true): VerdictChangeEvidence {
  return { id, url, published_at, quote_check: verified ? VERIFIED : { ...VERIFIED, verified: false, fuzzy_similarity: 0.5 } };
}

const POOL = [evidence("e_1", "https://example.org/a", { date: "2026-01-10", precision: "day" }), evidence("e_2", "https://example.org/b")];

const CURRENT: PublishedVerdictState = {
  claim_id: "c_1",
  verdict_id: "v_1",
  grade: "mostly_true",
  published_at: "2026-06-15T12:00:00Z",
  method_version: "mv_aaaaaaaaaaaaaaaa",
  pool: POOL,
};

function rejudge(grades: VerdictGrade[], cites: string[][]): VerdictChangeJudgement[] {
  return panel(...grades).map((j, i) => ({ ...j, evidence_used: cites[i] ?? [] }));
}

const CHANGE = { current: CURRENT, change_id: "vc_1", changed_at: "2026-09-01T00:00:00Z" } as const;

describe("newVerdictEvidenceIds", () => {
  it("counts verified items from a new page, or dated after the verdict", () => {
    const items = [
      ...POOL,
      evidence("e_new_page", "https://example.org/c"),
      evidence("e_unverified", "https://example.org/d", null, false),
      evidence("e_same_page_undated", "https://example.org/a"),
      evidence("e_same_page_later", "https://example.org/a", { date: "2026-07", precision: "month" }),
      evidence("e_same_page_same_day", "https://example.org/b", { date: "2026-06-15", precision: "day" }),
      evidence("e_same_page_next_day", "https://example.org/b", { date: "2026-06-16", precision: "day" }),
      evidence("e_same_page_year", "https://example.org/b", { date: "2026", precision: "year" }),
      evidence("e_same_page_exact", "https://example.org/b", { date: "2026-06-15T12:00:01Z", precision: "exact" }),
    ];
    expect(newVerdictEvidenceIds(CURRENT, items)).toEqual(["e_new_page", "e_same_page_exact", "e_same_page_later", "e_same_page_next_day"]);
  });
});

describe("decideVerdictChange", () => {
  it("never changes a verdict when the same evidence is judged again", () => {
    const outcome = decideVerdictChange({
      ...CHANGE,
      reason: "new_evidence",
      evidence: POOL,
      judgements: rejudge(["false", "false", "false"], [["e_1"], ["e_2"], ["e_1", "e_2"]]),
    });
    expect(outcome.changed).toBe(false);
    if (!outcome.changed) expect(outcome.why).toBe("no_new_evidence");
  });

  it("ignores new unverified evidence", () => {
    const outcome = decideVerdictChange({
      ...CHANGE,
      reason: "new_evidence",
      evidence: [...POOL, evidence("e_3", "https://example.org/c", null, false)],
      judgements: rejudge(["false", "false", "false"], [["e_3"], ["e_3"], ["e_3"]]),
    });
    expect(outcome.changed).toBe(false);
    if (!outcome.changed) expect(outcome.why).toBe("no_new_evidence");
  });

  it("changes the verdict when judges citing new evidence reach a different verdict", () => {
    const outcome = decideVerdictChange({
      ...CHANGE,
      reason: "new_evidence",
      evidence: [...POOL, evidence("e_3", "https://example.org/c"), evidence("e_4", "https://example.org/d")],
      judgements: rejudge(["false", "mostly_false", "unresolvable"], [["e_3"], ["e_1", "e_4"], []]),
      new_verdict_id: "v_2",
      method_version: "mv_aaaaaaaaaaaaaaaa",
    });
    expect(outcome.changed).toBe(true);
    if (!outcome.changed) return;
    expect(outcome.record).toEqual({
      id: "vc_1",
      claim_id: "c_1",
      old_verdict: "mostly_true",
      new_verdict: "mostly_false",
      reason: "new_evidence",
      evidence_added: ["e_4"],
      changed_at: "2026-09-01T00:00:00Z",
      old_verdict_id: "v_1",
      new_verdict_id: "v_2",
      method_version: "mv_aaaaaaaaaaaaaaaa",
    });
    expect(validateVerdictChange(outcome.record).valid).toBe(true);
  });

  it("does not change when a judge behind the new grade cites no new evidence", () => {
    const outcome = decideVerdictChange({
      ...CHANGE,
      reason: "new_evidence",
      evidence: [...POOL, evidence("e_3", "https://example.org/c")],
      judgements: rejudge(["false", "false", "false"], [["e_3"], ["e_3"], ["e_1"]]),
    });
    expect(outcome.changed).toBe(false);
    if (!outcome.changed) expect(outcome.why).toBe("new_evidence_not_cited");
  });

  it("does not change when the new panel publishes the same grade or does not publish", () => {
    const evidenceNow = [...POOL, evidence("e_3", "https://example.org/c")];
    const same = decideVerdictChange({ ...CHANGE, reason: "new_evidence", evidence: evidenceNow, judgements: rejudge(["mostly_true", "true", "mostly_true"], [["e_3"], ["e_3"], ["e_3"]]) });
    expect(same.changed ? null : same.why).toBe("same_grade");
    const split = decideVerdictChange({ ...CHANGE, reason: "new_evidence", evidence: evidenceNow, judgements: rejudge(["false", "true", "false"], [["e_3"], ["e_3"], ["e_3"]]) });
    expect(split.changed ? null : split.why).toBe("not_published");
    const thin = decideVerdictChange({ ...CHANGE, reason: "new_evidence", evidence: evidenceNow, judgements: rejudge([], []) });
    expect(thin.changed ? null : thin.why).toBe("not_published");
  });

  it("changes on a method change only when the method version differs", () => {
    const judgements = panel("unresolvable", "unresolvable", "unresolvable");
    const same = decideVerdictChange({ ...CHANGE, reason: "method_change", method_version: "mv_aaaaaaaaaaaaaaaa", judgements });
    expect(same.changed ? null : same.why).toBe("same_method_version");
    const changed = decideVerdictChange({ ...CHANGE, reason: "method_change", method_version: "mv_bbbbbbbbbbbbbbbb", judgements });
    expect(changed.changed).toBe(true);
    if (!changed.changed) return;
    expect(changed.record.reason).toBe("method_change");
    expect(changed.record.new_verdict).toBe("unresolvable");
    expect(changed.record.evidence_added).toEqual([]);
    expect(changed.record.method_version).toBe("mv_bbbbbbbbbbbbbbbb");
    expect(validateVerdictChange(changed.record).valid).toBe(true);
  });

  it("records a record fix with its note", () => {
    const outcome = decideVerdictChange({ ...CHANGE, reason: "record_fix", new_grade: "mixed", note: "Claim quote was attached to the wrong person." });
    expect(outcome.changed).toBe(true);
    if (!outcome.changed) return;
    expect(outcome.record).toMatchObject({ reason: "record_fix", old_verdict: "mostly_true", new_verdict: "mixed", note: "Claim quote was attached to the wrong person." });
    expect(validateVerdictChange(outcome.record).valid).toBe(true);
    expect(() => decideVerdictChange({ ...CHANGE, reason: "record_fix", new_grade: "mixed", note: " " })).toThrow("needs a note");
    const same = decideVerdictChange({ ...CHANGE, reason: "record_fix", new_grade: "mostly_true", note: "no-op" });
    expect(same.changed ? null : same.why).toBe("same_grade");
  });
});

function claim(id: string, claim_type: Claim["claim_type"], document_id: string, verified = true): RecomputableClaim {
  return {
    id,
    person_id: "s_person",
    document_id,
    claim_type,
    quote_check: verified ? VERIFIED : { ...VERIFIED, verified: false },
    stated_probability: claim_type === "prediction" ? { value: 0.8, kind: "exact" } : null,
  };
}

const GRADE_CYCLE: VerdictGrade[] = ["true", "mostly_true", "mixed", "false", "unresolvable", "true", "mostly_false"];
const TYPES: Claim["claim_type"][] = ["factual", "prediction", "promise", "guidance"];
const CLAIMS = Array.from({ length: 90 }, (_, i) => claim("c_" + String(i).padStart(3, "0"), TYPES[i % 4]!, "d_" + (i % 11)));
CLAIMS.push(claim("c_nc", "not_checkable", "d_0"), claim("c_unverified", "factual", "d_1", false), claim("c_pending", "promise", "d_2"));
const VERDICTS = CLAIMS.filter((c) => c.claim_type !== "not_checkable" && c.id !== "c_pending").map((c, i) => ({ claim_id: c.id, grade: GRADE_CYCLE[i % GRADE_CYCLE.length]! }));

describe("recomputePersonScores", () => {
  it("is deterministic: same seed and the same claims and verdicts in any order give the same result", () => {
    const first = recomputePersonScores(CLAIMS, VERDICTS, { seed: "opencred" });
    const again = recomputePersonScores(CLAIMS, VERDICTS, { seed: "opencred" });
    const shuffled = recomputePersonScores([...CLAIMS].reverse(), [...VERDICTS].reverse(), { seed: "opencred" });
    expect(again).toEqual(first);
    expect(shuffled).toEqual(first);
    expect(JSON.stringify(shuffled)).toBe(JSON.stringify(first));
  });

  it("samples verified claims with a published verdict and scores them with the scoring code", () => {
    const result = recomputePersonScores(CLAIMS, VERDICTS, { seed: "opencred" });
    expect(result.unverified_claim_ids).toEqual(["c_unverified"]);
    expect(result.unpublished_claim_ids).toEqual(["c_pending"]);
    expect(result.sample.counts.total).toBe(91);
    expect(result.sample.counts.sampled).toBe(60);
    expect(result.sample.excluded.map((c) => c.id)).toEqual(["c_nc"]);
    const grades = new Map(VERDICTS.map((v) => [v.claim_id, v.grade]));
    const expected = scoreTrackRecord(result.sample.sampled.map((c) => ({ claim_type: c.claim_type, grade: grades.get(c.id)!, stated_probability: c.stated_probability })));
    expect(result.scores).toEqual({ ...expected, not_checkable: 1 });
  });

  it("changes scores when a published verdict changes", () => {
    const factual = CLAIMS.filter((c) => c.claim_type === "factual" && c.quote_check.verified).slice(0, 8);
    const before = factual.map((c) => ({ claim_id: c.id, grade: "true" as VerdictGrade }));
    const after = before.map((v, i) => (i === 0 ? { ...v, grade: "false" as VerdictGrade } : v));
    const a = recomputePersonScores(factual, before, { seed: "s" }).scores.by_type.factual.sub_score!.score;
    const b = recomputePersonScores(factual, after, { seed: "s" }).scores.by_type.factual.sub_score!.score;
    expect(a).toBeCloseTo((100 * 10) / 12, 9);
    expect(b).toBeCloseTo((100 * 9) / 12, 9);
  });

  it("rejects claims from several people, duplicate verdicts and verdicts for unknown claims", () => {
    const one = claim("c_1", "factual", "d_1");
    expect(() => recomputePersonScores([one, { ...claim("c_2", "factual", "d_1"), person_id: "s_other" }], [], { seed: "s" })).toThrow("more than one person");
    expect(() => recomputePersonScores([one], [{ claim_id: "c_1", grade: "true" }, { claim_id: "c_1", grade: "false" }], { seed: "s" })).toThrow("More than one published verdict");
    expect(() => recomputePersonScores([one], [{ claim_id: "c_9", grade: "true" }], { seed: "s" })).toThrow("unknown claim");
  });
});
