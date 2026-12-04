import { describe, expect, it } from "bun:test";
import {
  MODEL_NOT_RECORDED,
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

  it("matches a model name only as a whole token, never inside a longer word", () => {
    const cases: [string, string | null][] = [
      ["museum-1", null],
      ["commander", null],
      ["commander-7b", null],
      ["glmnet", null],
      ["ayahuasca-1", null],
      ["claudette-2", null],
      ["gptx", null],
      ["grokking-large", null],
      ["myorg/museum-1", null],
      ["muse-spark", "meta"],
      ["command-r-plus", "cohere"],
      ["cohere/command-a", "cohere"],
      ["aya-expanse-32b", "cohere"],
      ["gpt4", "openai"],
      ["llama3", "meta"],
      ["claude3", "anthropic"],
      ["glm-5.3", "zhipu"],
      ["phi-4", "microsoft"],
      ["mistralai/museum-1", "mistral"],
    ];
    for (const [model, family] of cases) expect([model, modelFamilyOf(model)]).toEqual([model, family]);
  });

  it("puts two models of the same lab in one family", () => {
    expect(modelFamilyOf("claude-opus-4-6")).toBe(modelFamilyOf("claude-sonnet-4-6")!);
    expect(modelFamilyOf("gpt-5.4")).toBe(modelFamilyOf("o3")!);
  });
});

describe("decidePublication: one or two committed verdicts", () => {
  it("publishes identical committed verdicts", () => {
    const d = published(decidePublication(panel("mostly_true", "mostly_true")));
    expect(d.basis).toBe("unanimous");
    expect(d.grade).toBe("mostly_true");
    expect(d.shown_alongside).toEqual([]);
    expect(d.insufficient_evidence_note).toBeNull();
    expect(d.not_yet_due_note).toBeNull();
    expect(d.supporting_judgement_ids).toEqual(["ct_0", "ct_1"]);
    expect(d.rationale_judgement_ids).toEqual(["ct_0", "ct_1"]);
    expect(d.split).toBeNull();
    expect(d.request_more_judges).toBe(0);
  });

  it("publishes the grade nearer mixed when two verdicts differ by a grade, and shows the other", () => {
    const trueSide = published(decidePublication(panel("true", "mostly_true")));
    expect(trueSide.basis).toBe("adjacent_grades");
    expect(trueSide.grade).toBe("mostly_true");
    expect(trueSide.shown_alongside).toEqual(["true"]);
    expect(trueSide.supporting_judgement_ids).toEqual(["ct_1"]);
    expect(trueSide.rationale_judgement_ids).toEqual(["ct_1"]);

    const falseSide = published(decidePublication(panel("false", "mostly_false")));
    expect(falseSide.grade).toBe("mostly_false");
    expect(falseSide.shown_alongside).toEqual(["false"]);
  });

  it("treats mixed as adjacent to mostly_true and to mostly_false", () => {
    const up = published(decidePublication(panel("mostly_true", "mixed")));
    expect(up.basis).toBe("adjacent_grades");
    expect(up.grade).toBe("mixed");
    expect(up.shown_alongside).toEqual(["mostly_true"]);

    const down = published(decidePublication(panel("mixed", "mostly_false")));
    expect(down.grade).toBe("mixed");
    expect(down.shown_alongside).toEqual(["mostly_false"]);

    expect(published(decidePublication(panel("mixed", "mixed"))).basis).toBe("unanimous");
  });

  it("publishes two opposite-side verdicts as mixed, requests more judges and flags a spot check", () => {
    for (const grades of [
      ["true", "false"],
      ["mostly_true", "mostly_false"],
      ["true", "unresolvable", "mostly_false"],
    ] as VerdictGrade[][]) {
      const d = split(decidePublication(panel(...grades)));
      expect(d.split).toBe("opposite_sides");
      expect(d.request_more_judges).toBe(3);
      expect(d.spot_check).toBe(true);
      expect(d.supporting_judgement_ids).toEqual([]);
      expect(d.rationale_judgement_ids).toHaveLength(2);
    }
    expect(split(decidePublication(panel("true", "false"), { extra_judges_on_split: 2 })).request_more_judges).toBe(2);
  });

  it("publishes two same-side verdicts two grades apart as mixed and asks for more judges, without a spot check", () => {
    for (const grades of [
      ["true", "mixed"],
      ["mixed", "false", "unresolvable"],
    ] as VerdictGrade[][]) {
      const d = published(decidePublication(panel(...grades)));
      expect(d.basis).toBe("split");
      expect(d.grade).toBe("mixed");
      expect(d.split).toBe("beyond_one_grade");
      expect(d.request_more_judges).toBe(3);
      expect(d.spot_check).toBe(false);
    }
  });
});

describe("decidePublication: three or more committed verdicts publish the median", () => {
  it("publishes the middle grade of an odd panel and shows the others", () => {
    const d = published(decidePublication(panel("true", "mostly_true", "true")));
    expect(d.basis).toBe("median");
    expect(d.grade).toBe("true");
    expect(d.shown_alongside).toEqual(["mostly_true"]);
    expect(d.supporting_judgement_ids).toEqual(["ct_0", "ct_2"]);
    expect(d.rationale_judgement_ids).toEqual(["ct_0", "ct_2"]);
    expect(d.split).toBeNull();

    const spread = published(decidePublication(panel("true", "mostly_true", "mixed")));
    expect(spread.grade).toBe("mostly_true");
    expect(spread.shown_alongside).toEqual(["true", "mixed"]);
    expect(spread.split).toBeNull();
    expect(spread.request_more_judges).toBe(0);

    const five = published(decidePublication(panel("false", "mostly_false", "mostly_false", "mixed", "true")));
    expect(five.grade).toBe("mostly_false");
    expect(five.shown_alongside).toEqual(["true", "mixed", "false"]);
    expect(five.split).toBe("opposite_sides");
  });

  it("keeps the label unanimous when three or more verdicts agree", () => {
    const d = published(decidePublication(panel("mostly_false", "mostly_false", "mostly_false")));
    expect(d.basis).toBe("unanimous");
    expect(d.grade).toBe("mostly_false");
    expect(d.supporting_judgement_ids).toEqual(["ct_0", "ct_1", "ct_2"]);
  });

  it("takes, for an even panel, the middle grade nearer mixed, and mixed when the two middle grades are on opposite sides", () => {
    const sameSide = published(decidePublication(panel("true", "true", "mostly_true", "mostly_true")));
    expect(sameSide.basis).toBe("median");
    expect(sameSide.grade).toBe("mostly_true");
    expect(sameSide.shown_alongside).toEqual(["true"]);

    const falseSide = published(decidePublication(panel("false", "false", "mostly_false", "mixed")));
    expect(falseSide.grade).toBe("mostly_false");

    const nextToMixed = published(decidePublication(panel("true", "mostly_true", "mixed", "mixed")));
    expect(nextToMixed.grade).toBe("mixed");
    expect(nextToMixed.supporting_judgement_ids).toEqual(["ct_2", "ct_3"]);

    const divided = published(decidePublication(panel("true", "true", "false", "false")));
    expect(divided.basis).toBe("median");
    expect(divided.grade).toBe("mixed");
    expect(divided.shown_alongside).toEqual(["true", "false"]);
    expect(divided.supporting_judgement_ids).toEqual([]);
    expect(divided.rationale_judgement_ids).toEqual(["ct_0", "ct_1", "ct_2", "ct_3"]);
    expect(divided.split).toBe("opposite_sides");

    const uneven = published(decidePublication(panel("true", "mostly_true", "mostly_false", "false")));
    expect(uneven.grade).toBe("mixed");
    expect(uneven.rationale_judgement_ids).toEqual(["ct_1", "ct_2"]);
  });

  it("flags an opposite-side split whenever committed verdicts sit on both sides, whatever is published", () => {
    for (const grades of [
      ["true", "false", "true"],
      ["mostly_true", "mostly_false", "mostly_true"],
      ["mostly_true", "mixed", "mostly_false"],
      ["true", "true", "true", "true", "mostly_false"],
    ] as VerdictGrade[][]) {
      const d = published(decidePublication(panel(...grades)));
      expect(d.basis).toBe("median");
      expect(d.split).toBe("opposite_sides");
      expect(d.request_more_judges).toBe(3);
      expect(d.spot_check).toBe(true);
    }
    expect(published(decidePublication(panel("true", "false", "true"))).grade).toBe("true");
    expect(published(decidePublication(panel("mostly_true", "mixed", "mostly_false"))).grade).toBe("mixed");
    const sameSide = published(decidePublication(panel("true", "mixed", "true")));
    expect(sameSide.grade).toBe("true");
    expect(sameSide.split).toBeNull();
    expect(sameSide.spot_check).toBe(false);
  });
});

describe("decidePublication: one verdict cannot override the rest", () => {
  const TEN_TRUE = Array.from({ length: 10 }, (): VerdictGrade => "true");

  it("keeps true when ten judges say true and one says false, and flags the split", () => {
    const d = published(decidePublication(panel(...TEN_TRUE, "false")));
    expect(d.grade).toBe("true");
    expect(d.basis).toBe("median");
    expect(d.shown_alongside).toEqual(["false"]);
    expect(d.supporting_judgement_ids).toHaveLength(10);
    expect(d.supporting_judgement_ids).not.toContain("ct_10");
    expect(d.split).toBe("opposite_sides");
    expect(d.request_more_judges).toBe(3);
    expect(d.spot_check).toBe(true);
  });

  it("keeps true when ten judges say true and one says mostly_true or mixed", () => {
    const adjacent = published(decidePublication(panel(...TEN_TRUE, "mostly_true")));
    expect(adjacent.grade).toBe("true");
    expect(adjacent.shown_alongside).toEqual(["mostly_true"]);
    expect(adjacent.split).toBeNull();
    expect(adjacent.request_more_judges).toBe(0);

    const mixed = published(decidePublication(panel(...TEN_TRUE, "mixed")));
    expect(mixed.grade).toBe("true");
    expect(mixed.shown_alongside).toEqual(["mixed"]);
    expect(mixed.split).toBeNull();
  });

  it("publishes unresolvable when nine judges abstain and one says false, with false shown beside it", () => {
    const d = published(decidePublication(panel(...Array.from({ length: 9 }, (): VerdictGrade => "unresolvable"), "false")));
    expect(d.grade).toBe("unresolvable");
    expect(d.basis).toBe("majority_abstained");
    expect(d.shown_alongside).toEqual(["false"]);
    expect(d.abstained).toBe(9);
    expect(d.insufficient_evidence_note).toBe("9 of 10 judges found the evidence insufficient");
    expect(d.supporting_judgement_ids).toHaveLength(9);
    expect(d.supporting_judgement_ids).not.toContain("ct_9");
    expect(d.rationale_judgement_ids).toEqual(d.supporting_judgement_ids);
  });

  it("stays published as true when ten judges say true and one says not yet due", () => {
    const d = published(decidePublication(panel(...TEN_TRUE, "not_yet_due")));
    expect(d.grade).toBe("true");
    expect(d.basis).toBe("unanimous");
    expect(d.not_yet_due).toBe(1);
    expect(d.not_yet_due_note).toBe("1 of 11 judges found the claim not yet due");
    expect(d.supporting_judgement_ids).toHaveLength(10);
  });

  it("lets one verdict move the grade only when the others are evenly divided", () => {
    expect(published(decidePublication(panel("true", "true", "false", "false"))).grade).toBe("mixed");
    expect(published(decidePublication(panel("true", "true", "false", "false", "false"))).grade).toBe("false");
    expect(published(decidePublication(panel("true", "true", "false", "false", "true"))).grade).toBe("true");
  });
});

describe("decidePublication: abstentions and not yet due", () => {
  it("publishes from the committed verdicts with an 'n of m' note while abstentions are not a majority", () => {
    const agree = published(decidePublication(panel("true", "unresolvable", "true")));
    expect(agree.grade).toBe("true");
    expect(agree.basis).toBe("unanimous");
    expect(agree.abstained).toBe(1);
    expect(agree.insufficient_evidence_note).toBe("1 of 3 judges found the evidence insufficient");

    const half = published(decidePublication(panel("unresolvable", "false", "mostly_false", "unresolvable")));
    expect(half.grade).toBe("mostly_false");
    expect(half.basis).toBe("adjacent_grades");
    expect(half.shown_alongside).toEqual(["false"]);
    expect(half.insufficient_evidence_note).toBe("2 of 4 judges found the evidence insufficient");

    const one = published(decidePublication(panel("mostly_true", "unresolvable")));
    expect(one.grade).toBe("mostly_true");
    expect(one.insufficient_evidence_note).toBe("1 of 2 judges found the evidence insufficient");
  });

  it("publishes unresolvable when abstentions are a strict majority of the panel", () => {
    const d = published(decidePublication(panel("unresolvable", "mostly_true", "unresolvable")));
    expect(d.grade).toBe("unresolvable");
    expect(d.basis).toBe("majority_abstained");
    expect(d.shown_alongside).toEqual(["mostly_true"]);
    expect(d.insufficient_evidence_note).toBe("2 of 3 judges found the evidence insufficient");
    expect(d.supporting_judgement_ids).toEqual(["ct_0", "ct_2"]);

    const sides = published(decidePublication(panel("unresolvable", "true", "unresolvable", "false", "unresolvable")));
    expect(sides.grade).toBe("unresolvable");
    expect(sides.shown_alongside).toEqual(["true", "false"]);
    expect(sides.split).toBe("opposite_sides");
    expect(sides.spot_check).toBe(true);
  });

  it("publishes unresolvable when every judge abstains", () => {
    const d = published(decidePublication(panel("unresolvable", "unresolvable", "unresolvable")));
    expect(d.basis).toBe("all_abstained");
    expect(d.grade).toBe("unresolvable");
    expect(d.abstained).toBe(3);
    expect(d.shown_alongside).toEqual([]);
    expect(d.insufficient_evidence_note).toBeNull();
    expect(d.supporting_judgement_ids).toEqual(["ct_0", "ct_1", "ct_2"]);
  });

  it("is not yet due only when every verdict says so", () => {
    const all = decidePublication(panel("not_yet_due", "not_yet_due", "not_yet_due"));
    expect(all.status).toBe("not_yet_due");
    if (all.status === "not_yet_due") expect(all.not_yet_due).toBe(3);
    expect(decidePublication(panel("not_yet_due")).status).toBe("not_yet_due");
  });

  it("sets not-yet-due verdicts aside and notes them when any other verdict exists", () => {
    const d = published(decidePublication(panel("true", "true", "not_yet_due")));
    expect(d.grade).toBe("true");
    expect(d.not_yet_due).toBe(1);
    expect(d.not_yet_due_note).toBe("1 of 3 judges found the claim not yet due");
    expect(d.insufficient_evidence_note).toBeNull();

    const outnumbered = published(decidePublication(panel("not_yet_due", "not_yet_due", "not_yet_due", "mostly_false")));
    expect(outnumbered.grade).toBe("mostly_false");
    expect(outnumbered.not_yet_due_note).toBe("3 of 4 judges found the claim not yet due");

    const noCommitted = published(decidePublication(panel("unresolvable", "not_yet_due", "not_yet_due")));
    expect(noCommitted.grade).toBe("unresolvable");
    expect(noCommitted.basis).toBe("all_abstained");
    expect(noCommitted.insufficient_evidence_note).toBe("1 of 3 judges found the evidence insufficient");
    expect(noCommitted.not_yet_due_note).toBe("2 of 3 judges found the claim not yet due");

    // The abstention majority is counted over the whole panel, not-yet-due verdicts included.
    const notMajority = published(decidePublication(panel("unresolvable", "unresolvable", "not_yet_due", "true")));
    expect(notMajority.grade).toBe("true");
    const majority = published(decidePublication(panel("unresolvable", "unresolvable", "unresolvable", "not_yet_due", "true")));
    expect(majority.grade).toBe("unresolvable");
  });

  it("ignores input order", () => {
    for (const grades of [
      ["true", "unresolvable", "mostly_true", "true"],
      ["false", "true", "mixed", "not_yet_due", "mostly_false", "unresolvable"],
    ] as VerdictGrade[][]) {
      const judgements = panel(...grades);
      expect(decidePublication([...judgements].reverse())).toEqual(decidePublication(judgements));
    }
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
      counted_verdicts: 1,
      model_families: ["anthropic"],
      counted_model_families: 1,
      verdicts_without_known_family: 0,
      text: "1 verdict from 1 contributor, 1 model family (anthropic), model name as declared by the contributor",
    });
  });

  it("records the model family without requiring one", () => {
    const d = decidePublication([{ id: "ct_b", contributor: "b", model: "my-finetune-7b", grade: "true" }]);
    expect(d.status).toBe("published");
    expect(d.families).toEqual([]);
    expect(d.unknown_family_models).toEqual(["my-finetune-7b"]);
    expect(d.label.text).toBe("1 verdict from 1 contributor, model family not recognised, model name as declared by the contributor");
    expect(d.label.verdicts_without_known_family).toBe(1);
    expect(d.label.counted_model_families).toBe(0);
  });

  it("says the model was not recorded for a verdict whose source names none", () => {
    const imported = { contributor: "etak-labs", model: MODEL_NOT_RECORDED };
    expect(modelFamilyOf(MODEL_NOT_RECORDED)).toBeNull();
    expect(publicationLabel([imported]).text).toBe("1 verdict from 1 contributor, model not recorded");
    expect(publicationLabel([imported, { contributor: "a", model: "claude-opus-4-6" }]).text).toBe(
      "2 verdicts from 2 contributors, 1 model family (anthropic), model name as declared by the contributor",
    );
  });

  it("records every verdict, and counts how well checked a claim is by contributors", () => {
    const d = decidePublication([
      { id: "ct_a", contributor: "alice", model: "claude-opus-4-6", grade: "true" },
      { id: "ct_b", contributor: "alice", model: "gpt-5.4", grade: "true" },
      { id: "ct_c", contributor: "bob", model: "claude-opus-4-6", grade: "true" },
    ]);
    expect(d.status).toBe("published");
    expect(d.judges).toBe(3);
    expect(d.contributors).toBe(2);
    expect(d.label).toMatchObject({ verdicts: 3, contributors: 2, counted_verdicts: 2, model_families: ["anthropic", "openai"], counted_model_families: 2 });
    expect(d.label.text).toBe("3 verdicts from 2 contributors (counted as 2), 2 model families (anthropic, openai), model names as declared by the contributors");
    expect(publicationLabel([]).text).toBe("no verdicts yet");
    expect(publicationLabel([])).toMatchObject({ counted_verdicts: 0, counted_model_families: 0 });
  });

  it("counts one contributor once, whatever model names it declares", () => {
    const oneAccount = ["claude-opus-4-6", "gpt-5.4", "gemini-2.5-pro", "grok-4"].map((model) => ({ contributor: "alice", model }));
    const label = publicationLabel(oneAccount);
    expect(label).toMatchObject({ verdicts: 4, contributors: 1, counted_verdicts: 1, model_families: ["anthropic", "google", "openai", "xai"], counted_model_families: 1 });
    expect(label.text).toBe("4 verdicts from 1 contributor (counted as 1), 4 model families (anthropic, google, openai, xai), model names as declared by the contributor");

    const two = publicationLabel([
      { contributor: "alice", model: "claude-opus-4-6" },
      { contributor: "bob", model: "gpt-5.4" },
    ]);
    expect(two).toMatchObject({ counted_verdicts: 2, counted_model_families: 2 });
    expect(two.text).toBe("2 verdicts from 2 contributors, 2 model families (anthropic, openai), model names as declared by the contributors");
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
    const split = decideVerdictChange({ ...CHANGE, reason: "new_evidence", evidence: evidenceNow, judgements: rejudge(["false", "true"], [["e_3"], ["e_3"]]) });
    expect(split.changed ? null : split.why).toBe("not_published");
    const divided = decideVerdictChange({ ...CHANGE, reason: "new_evidence", evidence: evidenceNow, judgements: rejudge(["false", "true", "false", "true"], [["e_3"], ["e_3"], ["e_3"], ["e_3"]]) });
    expect(divided.changed ? null : divided.why).toBe("not_published");
    const thin = decideVerdictChange({ ...CHANGE, reason: "new_evidence", evidence: evidenceNow, judgements: rejudge([], []) });
    expect(thin.changed ? null : thin.why).toBe("not_published");
  });

  it("changes to the median grade of the new panel when the judges behind it cite new evidence", () => {
    const evidenceNow = [...POOL, evidence("e_3", "https://example.org/c")];
    const outcome = decideVerdictChange({ ...CHANGE, reason: "new_evidence", evidence: evidenceNow, judgements: rejudge(["false", "true", "false"], [["e_3"], ["e_1"], ["e_3"]]) });
    expect(outcome.changed).toBe(true);
    if (!outcome.changed) return;
    expect(outcome.record.new_verdict).toBe("false");
    expect(outcome.record.evidence_added).toEqual(["e_3"]);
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
