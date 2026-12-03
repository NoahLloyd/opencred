import type {
  Claim,
  Contribution,
  ExtractionContribution,
  ResearchContribution,
  VerdictContribution,
  VerdictGrade,
} from "./generated/types.js";
import type { PublicationDecision } from "./publication.js";
import { claimProvenance } from "./contribution-checks.js";
import { pairExtractionQuotes, verifiedExtractionQuotes } from "./extraction-comparison.js";
import { GRADED_VERDICTS, isGradedVerdict } from "./validate.js";

/** Contribution kinds that spot checks re-run. */
export type SpotCheckKind = "extraction" | "research" | "verdict";

export const SPOT_CHECK_KINDS: readonly SpotCheckKind[] = ["extraction", "research", "verdict"] as const;

/** Share of eligible contributions of each kind drawn at random for a re-run. */
export const SPOT_CHECK_DEFAULT_RATES: Readonly<Record<SpotCheckKind, number>> = {
  extraction: 0.05,
  research: 0.05,
  verdict: 0.05,
};

/**
 * Share drawn when the contributor did more than one step on the same claim (extracting its document,
 * writing its criteria, researching it, judging it). Nobody is stopped from doing several steps, so
 * that work is checked five times as often instead.
 */
export const SPOT_CHECK_MULTI_STEP_RATES: Readonly<Record<SpotCheckKind, number>> = {
  extraction: 0.25,
  research: 0.25,
  verdict: 0.25,
};

export type SpotCheckContribution = ExtractionContribution | ResearchContribution | VerdictContribution;

/** True when the contribution comes from an external auditor account (contributor_role "auditor"). */
export function isSpotCheckAuditor(contribution: Pick<Contribution, "contributor_role">): boolean {
  return contribution.contributor_role === "auditor";
}

/**
 * The seeded draw for one contribution, uniform in [0, 1): the 32-bit FNV-1a hash of the UTF-8 bytes
 * of `seed + "\0" + id`, mixed with the murmur3 finaliser. A contribution is drawn when its value is
 * below its kind's rate, so its draw depends only on the seed and its own id.
 */
export function spotCheckDraw(seed: string, id: string): number {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(seed + "\u0000" + id)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 0x100000000;
}

export interface SpotCheckSelectionOptions {
  /** Public seed, published after the contributions it selects from so nobody knows in advance what is checked. */
  seed: string;
  /** Per-kind random re-run rates in [0, 1]; missing kinds use SPOT_CHECK_DEFAULT_RATES. */
  rates?: Partial<Record<SpotCheckKind, number>>;
  /** Per-kind rates for contributions whose contributor did more than one step on the same claim; missing kinds use SPOT_CHECK_MULTI_STEP_RATES. */
  multi_step_rates?: Partial<Record<SpotCheckKind, number>>;
  /** The claims the contributions are about. Needed to tell who did more than one step on a claim; without them only the base rates apply. */
  claims?: readonly Pick<Claim, "id" | "document_id">[];
  /** Publication decisions by claim; every claim published with spot_check (an opposite-side split) is always selected. */
  publication_decisions?: readonly { claim_id: string; decision: PublicationDecision }[];
}

export interface SpotCheckSelectionParams {
  seed: string;
  rates: Record<SpotCheckKind, number>;
  multi_step_rates: Record<SpotCheckKind, number>;
}

/**
 * random: drawn at the kind's rate; multi_step: drawn at the raised rate because the contributor did
 * more than one step on the claim; opposite_split: the claim published on an opposite-side split.
 */
export type SpotCheckReason = "random" | "multi_step" | "opposite_split";

/** What a task re-runs: an extraction of one person's document, or research or judging of one claim under one criteria record. */
export type SpotCheckTarget =
  | { kind: "extraction"; person_id: string; document_id: string }
  | { kind: "research" | "verdict"; claim_id: string; criteria_id: string };

/** One unit of work for the auditor: redo this step for this target, then submit it as an auditor contribution. */
export type SpotCheckTask = {
  /** Stable id from the kind and the target. */
  id: string;
  /** Selected original contributions, sorted by id. */
  contribution_ids: string[];
  /** Why the originals were selected, in SpotCheckReason order. */
  reasons: SpotCheckReason[];
} & SpotCheckTarget;

export interface SpotCheckWorkList {
  /** Extraction tasks first, then research, then verdict; each kind sorted by task id. */
  tasks: SpotCheckTask[];
  counts: Record<SpotCheckKind, { eligible: number; selected: number }>;
  /** Claims published on an opposite-side split, sorted. */
  opposite_split_claim_ids: string[];
  params: SpotCheckSelectionParams;
}

const REASON_ORDER: readonly SpotCheckReason[] = ["random", "multi_step", "opposite_split"];

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isSpotCheckContribution(contribution: Contribution): contribution is SpotCheckContribution {
  return contribution.kind === "extraction" || contribution.kind === "research" || contribution.kind === "verdict";
}

function taskTarget(contribution: SpotCheckContribution): { id: string } & SpotCheckTarget {
  if (contribution.kind === "extraction") {
    const { person_id, document_id } = contribution.payload;
    return { id: "extraction:" + person_id + ":" + document_id, kind: "extraction", person_id, document_id };
  }
  const { claim_id, criteria_id } = contribution.payload;
  return { id: contribution.kind + ":" + claim_id + ":" + criteria_id, kind: contribution.kind, claim_id, criteria_id };
}

/**
 * Ids of the extraction, research and verdict contributions whose contributor did more than one step
 * on the same claim. A research or verdict contribution counts when its contributor also extracted the
 * claim's document, wrote criteria for the claim, or did the other of research and judging on it; an
 * extraction counts when its contributor did any later step on a claim from that document.
 */
export function multiStepContributionIds(contributions: readonly Contribution[], claims: readonly Pick<Claim, "id" | "document_id">[]): Set<string> {
  const ids = new Set<string>();
  const byDocument = new Map<string, Contribution[]>();
  const byClaim = new Map<string, Contribution[]>();
  const push = (map: Map<string, Contribution[]>, key: string, contribution: Contribution) => {
    const list = map.get(key);
    if (list) list.push(contribution);
    else map.set(key, [contribution]);
  };
  for (const contribution of contributions) {
    if (contribution.kind === "extraction") push(byDocument, contribution.payload.document_id, contribution);
    else if (contribution.kind === "criteria" || contribution.kind === "research" || contribution.kind === "verdict") push(byClaim, contribution.payload.claim_id, contribution);
  }
  for (const claim of claims) {
    const own = [...(byDocument.get(claim.document_id) ?? []), ...(byClaim.get(claim.id) ?? [])];
    const provenance = claimProvenance(claim, own);
    const multi = new Map(provenance.multi_step_contributors.map((entry) => [entry.contributor, new Set<string>(entry.steps)]));
    for (const contribution of own) {
      if (contribution.contributor_role === "auditor" || contribution.check_results.status === "failed") continue;
      if (multi.get(contribution.contributor)?.has(contribution.kind)) ids.add(contribution.id);
    }
  }
  return ids;
}

/**
 * Selects the contributions an external auditor re-runs and groups them into tasks.
 *
 * Eligible: extraction, research and verdict contributions from ordinary contributors whose checks did
 * not fail; extractions only when they cover a whole document (a single submission is not meant to be
 * complete). Each eligible contribution is drawn independently with spotCheckDraw at its kind's rate,
 * so selection never depends on input order. A contribution whose contributor did more than one step
 * on the same claim (see multiStepContributionIds) is drawn at the raised multi-step rate with the
 * same draw value, so everything the base rate selects is still selected. Every research and verdict
 * contribution on a claim published on an opposite-side split is selected as well.
 */
export function selectSpotChecks(contributions: readonly Contribution[], options: SpotCheckSelectionOptions): SpotCheckWorkList {
  const params: SpotCheckSelectionParams = {
    seed: options.seed,
    rates: { ...SPOT_CHECK_DEFAULT_RATES, ...options.rates },
    multi_step_rates: { ...SPOT_CHECK_MULTI_STEP_RATES, ...options.multi_step_rates },
  };
  for (const kind of SPOT_CHECK_KINDS) {
    for (const rate of [params.rates[kind], params.multi_step_rates[kind]]) {
      if (!(rate >= 0 && rate <= 1)) throw new RangeError(kind + " rate must be between 0 and 1, got " + rate);
    }
  }
  const multiStep = multiStepContributionIds(contributions, options.claims ?? []);

  const splitClaims = new Set<string>();
  for (const { claim_id, decision } of options.publication_decisions ?? []) {
    if (decision.status === "published" && decision.spot_check) splitClaims.add(claim_id);
  }

  const sorted = [...contributions].sort((a, b) => compareStrings(a.id, b.id));
  const counts = Object.fromEntries(SPOT_CHECK_KINDS.map((kind) => [kind, { eligible: 0, selected: 0 }])) as SpotCheckWorkList["counts"];
  const tasks = new Map<string, SpotCheckTask>();
  for (let i = 0; i < sorted.length; i++) {
    const contribution = sorted[i]!;
    if (i > 0 && contribution.id === sorted[i - 1]!.id) throw new Error("Duplicate contribution id: " + contribution.id);
    if (!isSpotCheckContribution(contribution) || isSpotCheckAuditor(contribution)) continue;
    if (contribution.check_results.status === "failed") continue;
    if (contribution.kind === "extraction" && contribution.payload.intake_kind !== "document_extraction") continue;
    counts[contribution.kind].eligible += 1;

    const reasons = new Set<SpotCheckReason>();
    const draw = spotCheckDraw(params.seed, contribution.id);
    if (draw < params.rates[contribution.kind]) reasons.add("random");
    else if (multiStep.has(contribution.id) && draw < params.multi_step_rates[contribution.kind]) reasons.add("multi_step");
    if (contribution.kind !== "extraction" && splitClaims.has(contribution.payload.claim_id)) reasons.add("opposite_split");
    if (reasons.size === 0) continue;
    counts[contribution.kind].selected += 1;

    const target = taskTarget(contribution);
    const task = tasks.get(target.id) ?? { ...target, contribution_ids: [], reasons: [] };
    task.contribution_ids.push(contribution.id);
    task.reasons = REASON_ORDER.filter((reason) => reasons.has(reason) || task.reasons.includes(reason));
    tasks.set(target.id, task);
  }

  return {
    tasks: [...tasks.values()].sort(
      (a, b) => SPOT_CHECK_KINDS.indexOf(a.kind) - SPOT_CHECK_KINDS.indexOf(b.kind) || compareStrings(a.id, b.id),
    ),
    counts,
    opposite_split_claim_ids: [...splitClaims].sort(compareStrings),
    params,
  };
}

/** Claims found by one extraction and not the other, matched by quote. */
export interface ExtractionSpotCheck {
  /** Claims both extractions found. */
  matched: number;
  /** Verified quotes the auditor extracted that match no verified claim in the original. */
  missed_by_original: string[];
  /** Verified quotes the original extracted that match no verified claim in the auditor's re-run. */
  missed_by_auditor: string[];
  /** Quotes in the original that failed the quote check; left out of the comparison. */
  failed_checks: string[];
}

export interface ResearchSpotCheckItem {
  url: string;
  quote: string;
}

export interface ResearchSpotCheck {
  /** Verified evidence the auditor found on pages the original never cited. */
  missed_by_original: ResearchSpotCheckItem[];
  /** Original evidence whose quote failed the quote check or whose note was hidden by the figure check. */
  failed_checks: (ResearchSpotCheckItem & { quote_verified: boolean; note_hidden: boolean })[];
  /** Evidence items in the original. */
  original_items: number;
}

/**
 * same_grade: identical grades; same_side: both committed and not on opposite sides (mixed sits on
 * neither side); opposite_side: one on the true side, the other on the false side; abstention_differs:
 * the grades differ and at least one is unresolvable or not_yet_due.
 */
export type SpotCheckVerdictAgreement = "same_grade" | "same_side" | "opposite_side" | "abstention_differs";

export interface VerdictSpotCheck {
  original_grade: VerdictGrade;
  reference_grade: VerdictGrade;
  agreement: SpotCheckVerdictAgreement;
  /** Steps apart on the graded scale when both grades are committed, else null. */
  grade_distance: number | null;
}

/** One original contribution compared with one auditor re-run. Records only: nothing here weights anyone. */
export type SpotCheckResult = {
  task_id: string;
  reasons: SpotCheckReason[];
  original_contribution_id: string;
  original_contributor: string;
  original_model: string;
  auditor_contribution_id: string;
  auditor: string;
  auditor_model: string;
} & (
  | { kind: "extraction"; extraction: ExtractionSpotCheck }
  | { kind: "research"; research: ResearchSpotCheck }
  | { kind: "verdict"; verdict: VerdictSpotCheck }
);

const MIXED_POSITION = GRADED_VERDICTS.indexOf("mixed");

/**
 * Compares a verdict with a reference grade: an auditor's re-run, or (for known-answer claims) the
 * known outcome. Uses the publication rule's opposite-side test.
 */
export function compareSpotCheckVerdicts(original: VerdictGrade, reference: VerdictGrade): VerdictSpotCheck {
  const result = { original_grade: original, reference_grade: reference };
  if (!isGradedVerdict(original) || !isGradedVerdict(reference)) {
    return { ...result, agreement: original === reference ? "same_grade" : "abstention_differs", grade_distance: null };
  }
  const a = GRADED_VERDICTS.indexOf(original) - MIXED_POSITION;
  const b = GRADED_VERDICTS.indexOf(reference) - MIXED_POSITION;
  const agreement = a === b ? "same_grade" : a * b < 0 ? "opposite_side" : "same_side";
  return { ...result, agreement, grade_distance: Math.abs(a - b) };
}

function quotesByCheck(contribution: ExtractionContribution, verified: boolean): string[] {
  const checks = contribution.check_results.quote_checks ?? [];
  return contribution.payload.claims.filter((_, i) => (checks[i]?.verified === true) === verified).map((claim) => claim.quote);
}

/**
 * Pairs verified claims one to one by normalised quote with pairExtractionQuotes (identical quotes
 * first, then containment), the same pairing the extraction completeness rule uses.
 * check_results.quote_checks[i] belongs to payload.claims[i], as the verifier writes them; a missing
 * check counts as unverified.
 */
function compareExtractions(original: ExtractionContribution, rerun: ExtractionContribution): ExtractionSpotCheck {
  const pairing = pairExtractionQuotes(verifiedExtractionQuotes(original), verifiedExtractionQuotes(rerun));
  return {
    matched: pairing.matched,
    missed_by_original: pairing.only_in_b,
    missed_by_auditor: pairing.only_in_a,
    failed_checks: quotesByCheck(original, false),
  };
}

/** check_results.quote_checks[i] and figure_checks[i] belong to payload.evidence[i], as the verifier writes them; a missing check counts as unverified. */
function compareResearch(original: ResearchContribution, rerun: ResearchContribution): ResearchSpotCheck {
  const { quote_checks: quoteChecks = [], figure_checks: figureChecks = [] } = original.check_results;
  const failed: ResearchSpotCheck["failed_checks"] = [];
  original.payload.evidence.forEach((item, i) => {
    const quoteVerified = quoteChecks[i]?.verified === true;
    const noteHidden = figureChecks[i]?.note_hidden === true;
    if (!quoteVerified || noteHidden) failed.push({ url: item.url, quote: item.quote, quote_verified: quoteVerified, note_hidden: noteHidden });
  });
  const originalUrls = new Set(original.payload.evidence.map((item) => item.url));
  const rerunChecks = rerun.check_results.quote_checks ?? [];
  return {
    missed_by_original: rerun.payload.evidence
      .filter((item, i) => rerunChecks[i]?.verified === true && !originalUrls.has(item.url))
      .map((item) => ({ url: item.url, quote: item.quote })),
    failed_checks: failed,
    original_items: original.payload.evidence.length,
  };
}

/**
 * Takes an auditor's re-run for one task and compares it with each original the task selected,
 * returning one result per original, sorted by original id. Throws when the re-run is not from an
 * auditor, failed its checks, or does not redo the task's step for the task's target.
 */
export function intakeSpotCheckRerun(task: SpotCheckTask, originals: readonly Contribution[], rerun: Contribution): SpotCheckResult[] {
  if (!isSpotCheckAuditor(rerun)) throw new Error("Re-run " + rerun.id + " is not from an auditor account");
  if (rerun.check_results.status === "failed") throw new Error("Re-run " + rerun.id + " failed its checks");
  if (!isSpotCheckContribution(rerun) || taskTarget(rerun).id !== task.id) {
    throw new Error("Re-run " + rerun.id + " (" + rerun.kind + ") does not redo task " + task.id);
  }
  const byId = new Map(originals.map((original) => [original.id, original]));

  return [...task.contribution_ids].sort(compareStrings).map((id) => {
    const original = byId.get(id);
    if (!original) throw new Error("Original contribution " + id + " for task " + task.id + " was not supplied");
    const base = {
      task_id: task.id,
      reasons: [...task.reasons],
      original_contribution_id: original.id,
      original_contributor: original.contributor,
      original_model: original.model,
      auditor_contribution_id: rerun.id,
      auditor: rerun.contributor,
      auditor_model: rerun.model,
    };
    if (original.kind === "extraction" && rerun.kind === "extraction") {
      return { ...base, kind: "extraction", extraction: compareExtractions(original, rerun) };
    }
    if (original.kind === "research" && rerun.kind === "research") {
      return { ...base, kind: "research", research: compareResearch(original, rerun) };
    }
    if (original.kind === "verdict" && rerun.kind === "verdict") {
      return { ...base, kind: "verdict", verdict: compareSpotCheckVerdicts(original.payload.grade, rerun.payload.grade) };
    }
    throw new Error("Original " + id + " (" + original.kind + ") is not a " + task.kind + " contribution");
  });
}

export interface SpotCheckContributorRecord {
  contributor: string;
  /** Sorted by task id, original contribution id, then auditor contribution id. */
  results: SpotCheckResult[];
}

/** Groups spot-check results by the original contributor, sorted by contributor. */
export function groupSpotCheckResultsByContributor(results: readonly SpotCheckResult[]): SpotCheckContributorRecord[] {
  const byContributor = new Map<string, SpotCheckResult[]>();
  for (const result of results) {
    const list = byContributor.get(result.original_contributor) ?? [];
    list.push(result);
    byContributor.set(result.original_contributor, list);
  }
  return [...byContributor.keys()].sort(compareStrings).map((contributor) => ({
    contributor,
    results: byContributor
      .get(contributor)!
      .sort(
        (a, b) =>
          compareStrings(a.task_id, b.task_id) ||
          compareStrings(a.original_contribution_id, b.original_contribution_id) ||
          compareStrings(a.auditor_contribution_id, b.auditor_contribution_id),
      ),
  }));
}

/**
 * A claim with a known outcome, mixed into judging assignments as a spot check. The sets come from
 * 6.2 and are not built yet; score a judge's verdict on one with compareSpotCheckVerdicts(grade, expected_grade).
 */
export interface SpotCheckKnownAnswer {
  claim_id: string;
  expected_grade: VerdictGrade;
}

export interface SpotCheckKnownAnswerMixOptions {
  /** Kept private until the assigned claims publish, so judges cannot work out which claims are known-answer. */
  seed: string;
  /** Known-answer claims to add per real claim, in [0, 1]; the count rounds up and is capped by the supply. */
  rate: number;
}

/**
 * Hook for mixing known-answer claims into one judge's assignment. Picks ceil(rate * claims) known-answer
 * claims by seeded draw and returns real and known-answer claim ids in one seeded order, so nothing
 * in the assignment marks which is which. With no known-answer claims it only reorders the assignment.
 */
export function mixSpotCheckKnownAnswers(
  claimIds: readonly string[],
  knownAnswers: readonly SpotCheckKnownAnswer[],
  options: SpotCheckKnownAnswerMixOptions,
): string[] {
  if (!(options.rate >= 0 && options.rate <= 1)) throw new RangeError("rate must be between 0 and 1, got " + options.rate);
  const real = new Set(claimIds);
  if (real.size !== claimIds.length) throw new Error("Duplicate claim id in assignment");
  for (const known of knownAnswers) {
    if (real.has(known.claim_id)) throw new Error("Known-answer claim " + known.claim_id + " is already in the assignment");
  }
  const seededOrder = (ids: readonly string[], stream: string) =>
    ids
      .map((id) => ({ id, draw: spotCheckDraw(options.seed, stream + "\u0000" + id) }))
      .sort((a, b) => a.draw - b.draw || compareStrings(a.id, b.id))
      .map(({ id }) => id);
  const count = Math.min(knownAnswers.length, Math.ceil(claimIds.length * options.rate));
  const picked = seededOrder(knownAnswers.map((known) => known.claim_id), "known_answer").slice(0, count);
  return seededOrder([...claimIds, ...picked], "order");
}
