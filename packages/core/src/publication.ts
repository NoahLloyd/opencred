import type {
  Claim,
  Document,
  EvidenceItem,
  GradedVerdict,
  Verdict,
  VerdictChange,
  VerdictChangeReason,
  VerdictGrade,
} from "./generated/types.js";
import { isClaimScoreEligible } from "./claim-eligibility.js";
import { type ScoringSample, type ScoringSampleOptions, sampleClaimsForScoring } from "./sampling.js";
import { type ScorableClaim, type TrackRecordScores, scoreTrackRecord } from "./scoring.js";
import { GRADED_VERDICTS, VERDICT_GRADES, assertValidRecord, isGradedVerdict, isScoredClaimType } from "./validate.js";

/** A claim publishes on its first verdict; how well checked it is shows on its label (publicationLabel). */
export const PUBLICATION_DEFAULT_MIN_JUDGES = 1;
/** Model families are recorded on every verdict and shown, never required. */
export const PUBLICATION_DEFAULT_MIN_FAMILIES = 0;
export const PUBLICATION_DEFAULT_EXTRA_JUDGES_ON_SPLIT = 3;

/**
 * Model families are the labs that trained a model. Each pattern matches a model name at the start
 * of the id or after a separator, so provider-prefixed ids ("anthropic/claude-opus-5-5",
 * "bedrock/anthropic.claude-3") resolve the same as bare ones ("claude-opus-4-6"). First match wins.
 */
export const MODEL_FAMILY_PATTERNS: readonly (readonly [RegExp, string])[] = [
  [/(^|[/.:])claude/, "anthropic"],
  [/(^|[/.:])(gpt|chatgpt|o[1-9](-|$)|codex)/, "openai"],
  [/(^|[/.:])(gemini|gemma)/, "google"],
  [/(^|[/.:])grok/, "xai"],
  [/(^|[/.:])(llama|muse)/, "meta"],
  [/(^|[/.:])(mistral|mixtral|codestral|magistral|ministral|devstral|pixtral)/, "mistral"],
  [/(^|[/.:])deepseek/, "deepseek"],
  [/(^|[/.:])(qwen|qwq)/, "alibaba"],
  [/(^|[/.:])kimi/, "moonshot"],
  [/(^|[/.:])glm/, "zhipu"],
  [/(^|[/.:])minimax/, "minimax"],
  [/(^|[/.:])nemotron/, "nvidia"],
  [/(^|[/.:])(command|aya)/, "cohere"],
  [/(^|[/.:])phi-?\d/, "microsoft"],
];

/** Provider prefixes recognised when the model name itself matches no pattern ("openai/some-new-model"). */
export const MODEL_FAMILY_PROVIDERS: Readonly<Record<string, string>> = {
  anthropic: "anthropic",
  openai: "openai",
  google: "google",
  xai: "xai",
  meta: "meta",
  "meta-llama": "meta",
  mistral: "mistral",
  mistralai: "mistral",
  deepseek: "deepseek",
  "deepseek-ai": "deepseek",
  qwen: "alibaba",
  alibaba: "alibaba",
  moonshotai: "moonshot",
  zai: "zhipu",
  "z-ai": "zhipu",
  zhipuai: "zhipu",
  minimax: "minimax",
  nvidia: "nvidia",
  cohere: "cohere",
  microsoft: "microsoft",
};

/** The family (training lab) of a model id, or null when it is not recognised. */
export function modelFamilyOf(model: string): string | null {
  const id = model.trim().toLowerCase();
  for (const [pattern, family] of MODEL_FAMILY_PATTERNS) {
    if (pattern.test(id)) return family;
  }
  const segments = id.split("/");
  for (const provider of segments.slice(0, -1)) {
    const family = MODEL_FAMILY_PROVIDERS[provider];
    if (family) return family;
  }
  return null;
}

/**
 * One verdict on a claim, as the publication rule reads it (from a verdict contribution). The judge is
 * the model; the contributor is the account that ran it. A contributor may run several models on a
 * claim, one verdict per model.
 */
export interface PublicationJudgement {
  /** Verdict contribution id. */
  id: string;
  /** Contributor account that ran the judge. */
  contributor: string;
  /** Model id recorded on the contribution: the judge. One judgement per contributor and model per claim. */
  model: string;
  grade: VerdictGrade;
}

export interface PublicationRuleOptions {
  /** Minimum verdicts, abstentions included. Defaults to 1. */
  min_judges?: number;
  /** Minimum distinct known model families among the judges. Defaults to 0: families are recorded, not required. */
  min_families?: number;
  /** Judges to request when a claim publishes on a split. Defaults to 3. */
  extra_judges_on_split?: number;
}

export interface PublicationRuleParams {
  min_judges: number;
  min_families: number;
  extra_judges_on_split: number;
}

/** How well checked a claim is, shown wherever its verdict is shown. */
export interface PublicationLabel {
  /** Verdicts on the claim, one per judge (contributor and model). */
  verdicts: number;
  /** Distinct contributor accounts behind those verdicts. */
  contributors: number;
  /** Distinct known model families, sorted. */
  model_families: string[];
  /** Verdicts whose model matched no known family. */
  verdicts_without_known_family: number;
  /** The label in words, for example "3 verdicts from 2 contributors, 2 model families (anthropic, openai)". */
  text: string;
}

interface PublicationPanel {
  /** Verdicts on the panel, one per judge (contributor and model). */
  judges: number;
  /** Distinct contributor accounts behind the verdicts. */
  contributors: number;
  label: PublicationLabel;
  /** Distinct known families, sorted. */
  families: string[];
  /** Distinct model ids with no known family, sorted; they count as judges but add no family. */
  unknown_family_models: string[];
  grade_counts: Record<VerdictGrade, number>;
  params: PublicationRuleParams;
}

export type PublicationDecision = PublicationPanel &
  (
    | {
        status: "published";
        /**
         * unanimous: every committed verdict identical; adjacent_grades: same side, one grade apart;
         * all_abstained: every judge returned unresolvable; split: committed verdicts on opposite
         * sides or two or more grades apart, published as mixed with every other grade shown.
         */
        basis: "unanimous" | "adjacent_grades" | "all_abstained" | "split";
        grade: VerdictGrade;
        /** Other committed grades shown beside the published one, in scale order. */
        shown_alongside: GradedVerdict[];
        abstained: number;
        /** "n of m judges found the evidence insufficient" when some, but not all, judges abstained. */
        insufficient_evidence_note: string | null;
        /** Judgements whose grade is the published grade, sorted by id. */
        supporting_judgement_ids: string[];
        /** On a split: opposite_sides (true and false side) or beyond_one_grade (same side, two grades apart); otherwise null. */
        split: "opposite_sides" | "beyond_one_grade" | null;
        /** Further judges to request: extra_judges_on_split on a split, otherwise 0. */
        request_more_judges: number;
        /** True when the claim joins the spot-check re-run sample (an opposite-side split). */
        spot_check: boolean;
      }
    | {
        status: "not_yet_due";
        /** Judges who returned not_yet_due; re-judge after the criteria's judge_at date. */
        not_yet_due: number;
      }
    | {
        status: "not_ready";
        missing_judges: number;
        missing_families: number;
        /** What the panel still needs, in words. */
        missing: string[];
      }
  );

const MIXED_POSITION = GRADED_VERDICTS.indexOf("mixed");

function gradePosition(grade: GradedVerdict): number {
  return GRADED_VERDICTS.indexOf(grade);
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function plural(n: number, word: string): string {
  return n + " " + word + (n === 1 ? "" : "s");
}

/**
 * The label of judges and model diversity for a set of verdicts on one claim. Families come from
 * modelFamilyOf; a model with no known family counts as a verdict and adds no family.
 */
export function publicationLabel(judgements: readonly Pick<PublicationJudgement, "contributor" | "model">[]): PublicationLabel {
  const families = [...new Set(judgements.map((j) => modelFamilyOf(j.model)).filter((family): family is string => family !== null))].sort(compareStrings);
  const contributors = new Set(judgements.map((j) => j.contributor)).size;
  const unknown = judgements.filter((j) => modelFamilyOf(j.model) === null).length;
  const familyText =
    families.length === 0
      ? "model family not recognised"
      : families.length + (families.length === 1 ? " model family" : " model families") + " (" + families.join(", ") + ")";
  return {
    verdicts: judgements.length,
    contributors,
    model_families: families,
    verdicts_without_known_family: unknown,
    text: judgements.length === 0 ? "no verdicts yet" : plural(judgements.length, "verdict") + " from " + plural(contributors, "contributor") + ", " + familyText,
  };
}

function resolveParams(options: PublicationRuleOptions): PublicationRuleParams {
  const params: PublicationRuleParams = {
    min_judges: options.min_judges ?? PUBLICATION_DEFAULT_MIN_JUDGES,
    min_families: options.min_families ?? PUBLICATION_DEFAULT_MIN_FAMILIES,
    extra_judges_on_split: options.extra_judges_on_split ?? PUBLICATION_DEFAULT_EXTRA_JUDGES_ON_SPLIT,
  };
  for (const [name, value] of Object.entries(params)) {
    if (!Number.isInteger(value) || value < 0) throw new RangeError(name + " must be a non-negative integer, got " + value);
  }
  return params;
}

/**
 * Applies the publication rule (how-it-works, "Publication rule") to one claim's blind judgements.
 *
 * Gates first: at least min_judges verdicts from at least min_families known model families,
 * abstentions included. By default that is one verdict from any model, so a claim publishes on its
 * first verdict and carries a label of how many judges and model families stand behind it. Any
 * not_yet_due holds the claim until its judge_at date. Otherwise, with
 * mixed on both sides for the same-side test and on neither side for the opposite-side test:
 * identical committed verdicts publish; same-side verdicts one grade apart publish the grade nearer
 * mixed with the others shown; abstentions are shown as "n of m judges found the evidence
 * insufficient"; every judge abstaining publishes unresolvable; verdicts on opposite sides, or on
 * the same side two grades apart, publish mixed with every other grade shown and ask for more
 * judges, and an opposite-side split is spot-checked. A claim is never unpublished by a later verdict.
 */
export function decidePublication(
  judgements: readonly PublicationJudgement[],
  options: PublicationRuleOptions = {},
): PublicationDecision {
  const params = resolveParams(options);
  const ids = new Set<string>();
  const judges = new Set<string>();
  for (const judgement of judgements) {
    const judge = JSON.stringify([judgement.contributor, judgement.model.trim().toLowerCase()]);
    if (ids.has(judgement.id)) throw new Error("Duplicate judgement id: " + judgement.id);
    if (judges.has(judge)) throw new Error("Contributor judged the claim twice with the same model: " + judgement.contributor + " (" + judgement.model + ")");
    ids.add(judgement.id);
    judges.add(judge);
  }

  const sorted = [...judgements].sort((a, b) => compareStrings(a.id, b.id));
  const families = new Set<string>();
  const unknownModels = new Set<string>();
  const gradeCounts = Object.fromEntries(VERDICT_GRADES.map((grade) => [grade, 0])) as Record<VerdictGrade, number>;
  for (const judgement of sorted) {
    const family = modelFamilyOf(judgement.model);
    if (family) families.add(family);
    else unknownModels.add(judgement.model);
    gradeCounts[judgement.grade] += 1;
  }
  const panel: PublicationPanel = {
    judges: sorted.length,
    contributors: new Set(sorted.map((j) => j.contributor)).size,
    label: publicationLabel(sorted),
    families: [...families].sort(compareStrings),
    unknown_family_models: [...unknownModels].sort(compareStrings),
    grade_counts: gradeCounts,
    params,
  };

  const missingJudges = Math.max(0, params.min_judges - panel.judges);
  const missingFamilies = Math.max(0, params.min_families - panel.families.length);
  if (missingJudges > 0 || missingFamilies > 0) {
    const missing: string[] = [];
    if (missingJudges > 0) missing.push("needs " + plural(missingJudges, "more judge") + " (has " + panel.judges + " of " + params.min_judges + ")");
    if (missingFamilies > 0) {
      const have = panel.families.length > 0 ? panel.families.join(", ") : "none";
      missing.push("needs judges from " + missingFamilies + (missingFamilies === 1 ? " more model family" : " more model families") + " (has " + have + ")");
    }
    if (panel.unknown_family_models.length > 0) missing.push("no known family for: " + panel.unknown_family_models.join(", "));
    return { ...panel, status: "not_ready", missing_judges: missingJudges, missing_families: missingFamilies, missing };
  }

  if (gradeCounts.not_yet_due > 0) return { ...panel, status: "not_yet_due", not_yet_due: gradeCounts.not_yet_due };

  const abstained = gradeCounts.unresolvable;
  const committed = sorted.filter((j): j is PublicationJudgement & { grade: GradedVerdict } => isGradedVerdict(j.grade));
  if (committed.length === 0) {
    return {
      ...panel,
      status: "published",
      basis: "all_abstained",
      grade: "unresolvable",
      shown_alongside: [],
      abstained,
      insufficient_evidence_note: null,
      supporting_judgement_ids: sorted.map((j) => j.id),
      split: null,
      request_more_judges: 0,
      spot_check: false,
    };
  }

  const positions = committed.map((j) => gradePosition(j.grade));
  const low = Math.min(...positions);
  const high = Math.max(...positions);
  const note = abstained > 0 ? abstained + " of " + panel.judges + " judges found the evidence insufficient" : null;
  const split = low < MIXED_POSITION && high > MIXED_POSITION ? "opposite_sides" : high - low > 1 ? "beyond_one_grade" : null;
  if (split) {
    return {
      ...panel,
      status: "published",
      basis: "split",
      grade: "mixed",
      shown_alongside: GRADED_VERDICTS.filter((g) => g !== "mixed" && gradeCounts[g] > 0),
      abstained,
      insufficient_evidence_note: note,
      supporting_judgement_ids: committed.filter((j) => j.grade === "mixed").map((j) => j.id),
      split,
      request_more_judges: params.extra_judges_on_split,
      spot_check: split === "opposite_sides",
    };
  }

  const grade = GRADED_VERDICTS[Math.abs(low - MIXED_POSITION) <= Math.abs(high - MIXED_POSITION) ? low : high]!;
  return {
    ...panel,
    status: "published",
    basis: low === high ? "unanimous" : "adjacent_grades",
    grade,
    shown_alongside: GRADED_VERDICTS.filter((g) => g !== grade && gradeCounts[g] > 0),
    abstained,
    insufficient_evidence_note: note,
    supporting_judgement_ids: committed.filter((j) => j.grade === grade).map((j) => j.id),
    split: null,
    request_more_judges: 0,
    spot_check: false,
  };
}

/** A judgement in a re-judging round, with the evidence it cites. */
export interface VerdictChangeJudgement extends PublicationJudgement {
  evidence_used: readonly string[];
}

export type VerdictChangeEvidence = Pick<EvidenceItem, "id" | "url" | "published_at" | "quote_check">;

/** The verdict currently published for a claim and the evidence pool it was judged on. */
export interface PublishedVerdictState {
  claim_id: string;
  verdict_id?: string | null;
  grade: VerdictGrade;
  /** ISO-8601 instant the verdict was published. */
  published_at: string;
  method_version?: string | null;
  /** Evidence pool the published verdict was judged on. */
  pool: readonly Pick<EvidenceItem, "id" | "url">[];
}

interface VerdictChangeCommon {
  current: PublishedVerdictState;
  /** Id for the VerdictChange record. */
  change_id: string;
  /** ISO-8601 instant the change takes effect. */
  changed_at: string;
  new_verdict_id?: string | null;
  note?: string | null;
}

export type VerdictChangeInput = VerdictChangeCommon &
  (
    | {
        reason: "new_evidence";
        /** The claim's whole evidence pool now. */
        evidence: readonly VerdictChangeEvidence[];
        judgements: readonly VerdictChangeJudgement[];
        options?: PublicationRuleOptions;
        method_version?: string | null;
      }
    | {
        reason: "method_change";
        /** Method version the re-judging ran under; must differ from the published verdict's. */
        method_version: string;
        judgements: readonly PublicationJudgement[];
        options?: PublicationRuleOptions;
      }
    | {
        reason: "record_fix";
        new_grade: VerdictGrade;
        /** Required: what was wrong in the record. */
        note: string;
        method_version?: string | null;
      }
  );

export type VerdictChangeOutcome =
  | { changed: true; record: VerdictChange; decision: PublicationDecision | null }
  | {
      changed: false;
      why: "no_new_evidence" | "not_published" | "same_grade" | "new_evidence_not_cited" | "same_method_version";
      detail: string;
      decision: PublicationDecision | null;
    };

function periodStart(date: NonNullable<EvidenceItem["published_at"]>): number {
  switch (date.precision) {
    case "year":
      return Date.parse(date.date + "-01-01T00:00:00Z");
    case "month":
      return Date.parse(date.date + "-01T00:00:00Z");
    case "day":
      return Date.parse(date.date + "T00:00:00Z");
    case "exact":
      return Date.parse(date.date);
  }
}

/**
 * Ids of verified evidence items that count as new against a published verdict: not in its pool,
 * and either from a page (url) not in its pool or dated after it. "Dated after" needs the whole
 * period of the item's date (UTC) to start after the verdict's publication instant. Sorted by id.
 */
export function newVerdictEvidenceIds(current: PublishedVerdictState, evidence: readonly VerdictChangeEvidence[]): string[] {
  const publishedAt = Date.parse(current.published_at);
  if (Number.isNaN(publishedAt)) throw new RangeError("published_at is not an ISO-8601 instant: " + current.published_at);
  const poolIds = new Set(current.pool.map((item) => item.id));
  const poolUrls = new Set(current.pool.map((item) => item.url));
  return evidence
    .filter((item) => item.quote_check.verified && !poolIds.has(item.id))
    .filter((item) => !poolUrls.has(item.url) || (item.published_at !== null && periodStart(item.published_at) > publishedAt))
    .map((item) => item.id)
    .sort(compareStrings);
}

/**
 * Applies the verdict-change rule (how-it-works, "Verdicts change only on new verified evidence").
 * new_evidence: the re-judging panel must publish a different grade under the publication rule, and
 * every judge behind the new grade must cite at least one new verified item; re-judging the same pool
 * never changes the verdict. method_change: the panel ran under a different method version and
 * publishes a different grade. record_fix: an explicit new grade with a note. A change returns a
 * schema-valid VerdictChange record.
 */
export function decideVerdictChange(input: VerdictChangeInput): VerdictChangeOutcome {
  const { current } = input;
  let newGrade: VerdictGrade;
  let evidenceAdded: string[] = [];
  let decision: PublicationDecision | null = null;
  let methodVersion: string | null | undefined;

  if (input.reason === "record_fix") {
    if (input.note.trim().length === 0) throw new Error("A record_fix change needs a note saying what was wrong");
    newGrade = input.new_grade;
    methodVersion = input.method_version;
  } else {
    let newIds: string[] = [];
    if (input.reason === "new_evidence") {
      newIds = newVerdictEvidenceIds(current, input.evidence);
      if (newIds.length === 0) {
        return { changed: false, why: "no_new_evidence", detail: "No verified evidence is new since the verdict; re-judging the same evidence never changes it", decision: null };
      }
    } else if (current.method_version === input.method_version) {
      return { changed: false, why: "same_method_version", detail: "Re-judging ran under the published verdict's method version " + input.method_version, decision: null };
    }
    decision = decidePublication(input.judgements, input.options);
    if (decision.status !== "published" || decision.basis === "split") {
      const state = decision.status === "published" ? "split" : decision.status;
      return { changed: false, why: "not_published", detail: "The re-judging panel did not settle on a grade (" + state + "); the published verdict stands", decision };
    }
    if (decision.grade === current.grade) {
      return { changed: false, why: "same_grade", detail: "The re-judging panel published the same grade " + current.grade, decision };
    }
    if (input.reason === "new_evidence") {
      const newIdSet = new Set(newIds);
      const byId = new Map<string, VerdictChangeJudgement>(input.judgements.map((j) => [j.id, j]));
      const cited = new Set<string>();
      for (const id of decision.supporting_judgement_ids) {
        const citedNew = byId.get(id)!.evidence_used.filter((e) => newIdSet.has(e));
        if (citedNew.length === 0) {
          return { changed: false, why: "new_evidence_not_cited", detail: "Judgement " + id + " reached " + decision.grade + " without citing new evidence", decision };
        }
        for (const e of citedNew) cited.add(e);
      }
      evidenceAdded = [...cited].sort(compareStrings);
    }
    newGrade = decision.grade;
    methodVersion = input.method_version;
  }

  if (newGrade === current.grade) {
    return { changed: false, why: "same_grade", detail: "The new grade equals the published grade " + current.grade, decision };
  }

  const record: Record<string, unknown> = {
    id: input.change_id,
    claim_id: current.claim_id,
    old_verdict: current.grade,
    new_verdict: newGrade,
    reason: input.reason satisfies VerdictChangeReason,
    evidence_added: evidenceAdded,
    changed_at: input.changed_at,
  };
  if (current.verdict_id !== undefined) record.old_verdict_id = current.verdict_id;
  if (input.new_verdict_id !== undefined) record.new_verdict_id = input.new_verdict_id;
  if (input.note !== undefined) record.note = input.note;
  if (methodVersion) record.method_version = methodVersion;
  return { changed: true, record: assertValidRecord("verdict_change", record), decision };
}

/** intake_kind is required on every Claim record; a claim without it is treated as a document extraction. */
export type RecomputableClaim = Pick<Claim, "id" | "person_id" | "document_id" | "claim_type" | "quote_check" | "stated_probability"> &
  Partial<Pick<Claim, "intake_kind">>;

export interface PersonScoreRecompute<T extends RecomputableClaim> {
  /** Sample over quote-verified claims that are not_checkable or have a published verdict. */
  sample: ScoringSample<T>;
  /** Per-type scores over the sampled claims' published verdicts; not_checkable counts sample.excluded. */
  scores: TrackRecordScores;
  /** Claims whose quote is not verified, sorted; never sampled or scored. */
  unverified_claim_ids: string[];
  /** Verified, scored-type claims with no published verdict yet, sorted. */
  unpublished_claim_ids: string[];
  /** Verified single-submission claims held out because their document's full extraction is not complete, sorted. */
  incomplete_extraction_claim_ids: string[];
}

/**
 * Recomputes one person's per-type scores from their claims and published verdicts with the seeded
 * scoring sample and the scoring maths. Deterministic: the result depends only on the seed and the
 * sets of claims and verdicts, never on input order. Call it after every published verdict or change.
 * Single-submission claims count only when documents lists their document with extraction_complete true
 * (isClaimScoreEligible), so omitting documents holds every single submission out.
 */
export function recomputePersonScores<T extends RecomputableClaim>(
  claims: readonly T[],
  publishedVerdicts: readonly Pick<Verdict, "claim_id" | "grade">[],
  options: ScoringSampleOptions,
  documents: readonly Pick<Document, "id" | "extraction_complete">[] = [],
): PersonScoreRecompute<T> {
  const people = new Set(claims.map((claim) => claim.person_id));
  if (people.size > 1) throw new Error("Claims belong to more than one person: " + [...people].sort(compareStrings).join(", "));
  const claimIds = new Set(claims.map((claim) => claim.id));
  const grades = new Map<string, VerdictGrade>();
  for (const verdict of publishedVerdicts) {
    if (!claimIds.has(verdict.claim_id)) throw new Error("Published verdict for an unknown claim: " + verdict.claim_id);
    if (grades.has(verdict.claim_id)) throw new Error("More than one published verdict for claim: " + verdict.claim_id);
    grades.set(verdict.claim_id, verdict.grade);
  }

  const documentsById = new Map(documents.map((document) => [document.id, document]));
  const unverified: string[] = [];
  const incomplete: string[] = [];
  const unpublished: string[] = [];
  const eligible: T[] = [];
  for (const claim of claims) {
    if (!claim.quote_check.verified) unverified.push(claim.id);
    else if (!isClaimScoreEligible(claim, documentsById)) incomplete.push(claim.id);
    else if (isScoredClaimType(claim.claim_type) && !grades.has(claim.id)) unpublished.push(claim.id);
    else eligible.push(claim);
  }

  const sample = sampleClaimsForScoring(eligible, options);
  const scorable: ScorableClaim[] = sample.sampled.map((claim) => ({
    claim_type: claim.claim_type,
    grade: grades.get(claim.id)!,
    stated_probability: claim.stated_probability,
  }));
  return {
    sample,
    scores: { ...scoreTrackRecord(scorable), not_checkable: sample.excluded.length },
    unverified_claim_ids: unverified.sort(compareStrings),
    unpublished_claim_ids: unpublished.sort(compareStrings),
    incomplete_extraction_claim_ids: incomplete.sort(compareStrings),
  };
}
