import type { Claim, Contribution, Criteria, ResearchContribution, VerdictContribution } from "./generated/types.js";

/**
 * A reviewer slot: a named reviewer whose review of a claim's criteria is part of the method. A slot
 * is filled by one account (an external auditor's), runs a published prompt and rubric, and its
 * reviews are marked with the slot's id. Slots are listed here so adding a reviewer is one more
 * entry; nothing else in the rule changes.
 */
export interface CriteriaReviewerSlot {
  /** The slot's id, which is also the account that fills it and the `reviewer_slot` on its reviews. */
  id: string;
  label: string;
  /** "automated": a model applies the slot's published prompt with no person in the loop. */
  kind: "automated";
  /** Repo-relative path of the prompt and rubric the slot applies; part of the method version. */
  prompt: string;
  /**
   * When true, criteria are not accepted until this slot has accepted them. When false the slot is
   * optional: its accept counts like any reviewer's, and a revise or reject from it at or before
   * the first accept turns the criteria back (see criteriaAcceptedTime).
   */
  required: boolean;
}

/**
 * The reviewer slots in force. Etak Labs, as the first external auditor, may run a low-cost model
 * over criteria records against the published rubric, leniently: it turns criteria back only for
 * obvious manipulation, vagueness or slant. The slot is optional, so criteria do not wait for it.
 */
export const CRITERIA_REVIEWER_SLOTS: readonly CriteriaReviewerSlot[] = [
  {
    id: "etak-labs",
    label: "Etak Labs automated rubric review",
    kind: "automated",
    prompt: "agent/prompts/criteria_rubric_review.md",
    required: false,
  },
];

/** The slot an account fills, or null. Account names are compared case-insensitively. */
export function criteriaReviewerSlotFor(account: string, slots: readonly CriteriaReviewerSlot[] = CRITERIA_REVIEWER_SLOTS): CriteriaReviewerSlot | null {
  return slots.find((slot) => slot.id === account.toLowerCase()) ?? null;
}

/** Outcome of a contribution rule check: passed, or failed with a reason. */
export interface ContributionRuleResult {
  passed: boolean;
  reason: string | null;
}

function parseTimestamp(value: string): number | null {
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

/** Each slot's latest decision on the criteria strictly before `at` (null when it has not reviewed them), in slot order. */
export function criteriaSlotDecisions(
  criteria: Criteria,
  at: string,
  slots: readonly CriteriaReviewerSlot[] = CRITERIA_REVIEWER_SLOTS,
): { slot: CriteriaReviewerSlot; decision: "accept" | "revise" | "reject" | null }[] {
  const atTime = parseTimestamp(at);
  const criteriaTime = parseTimestamp(criteria.submitted_at);
  return slots.map((slot) => {
    let latest: { time: number; decision: "accept" | "revise" | "reject" } | null = null;
    for (const review of criteria.reviews) {
      if (review.reviewer_slot !== slot.id) continue;
      const reviewTime = parseTimestamp(review.submitted_at);
      if (atTime === null || criteriaTime === null || reviewTime === null || reviewTime < criteriaTime || reviewTime >= atTime) continue;
      if (latest === null || reviewTime >= latest.time) latest = { time: reviewTime, decision: review.decision };
    }
    return { slot, decision: latest?.decision ?? null };
  });
}

/**
 * When criteria were accepted, as epoch milliseconds, or null when they are not accepted.
 *
 * Imported criteria (records with an `origin`) were written and reviewed in the pipeline they came
 * from, and count as accepted from their submission. Any other criteria are accepted at their first
 * `accept` review dated at or after the criteria, from a contributor or a reviewer slot; the
 * contribution API stores no review by the criteria's own author. They are not accepted when a
 * reviewer slot turned them back (`revise` or `reject`) at or before that first accept. Where a slot
 * is required, it must also have accepted, and acceptance dates from the last such accept.
 *
 * Acceptance is sticky: a review after it is recorded and shown, and never undoes it. Better
 * criteria replace accepted ones through a new record that supersedes them.
 */
export function criteriaAcceptedTime(criteria: Criteria, slots: readonly CriteriaReviewerSlot[] = CRITERIA_REVIEWER_SLOTS): number | null {
  const criteriaTime = parseTimestamp(criteria.submitted_at);
  if (criteriaTime === null) return null;
  if (criteria.origin) return criteriaTime;

  const reviews: { time: number; accept: boolean; slot: string | undefined }[] = [];
  for (const review of criteria.reviews) {
    const time = parseTimestamp(review.submitted_at);
    if (time === null || time < criteriaTime) continue;
    reviews.push({ time, accept: review.decision === "accept", slot: review.reviewer_slot });
  }
  const accepts = reviews.filter((review) => review.accept);
  if (accepts.length === 0) return null;
  const firstAccept = Math.min(...accepts.map((review) => review.time));
  const slotIds = new Set(slots.map((slot) => slot.id));
  if (reviews.some((review) => !review.accept && review.slot !== undefined && slotIds.has(review.slot) && review.time <= firstAccept)) return null;

  let acceptedAt = firstAccept;
  for (const slot of slots) {
    if (!slot.required) continue;
    const own = accepts.filter((review) => review.slot === slot.id);
    if (own.length === 0) return null;
    acceptedAt = Math.max(acceptedAt, Math.min(...own.map((review) => review.time)));
  }
  return acceptedAt;
}

/** True when the criteria were accepted strictly before `at` (see criteriaAcceptedTime). */
export function isCriteriaAcceptedAt(criteria: Criteria, at: string, slots: readonly CriteriaReviewerSlot[] = CRITERIA_REVIEWER_SLOTS): boolean {
  const atTime = parseTimestamp(at);
  const acceptedAt = criteriaAcceptedTime(criteria, slots);
  return atTime !== null && acceptedAt !== null && acceptedAt < atTime;
}

/**
 * Criteria before evidence: a research contribution is accepted only when the criteria it cites belong
 * to its claim, were submitted and accepted by review strictly before the research was submitted, and
 * had not been replaced by then. Criteria are replaced once a record superseding them is itself
 * accepted before the research. `criteria` may hold any criteria records; only the claim's are used.
 */
export function checkCriteriaBeforeEvidence(
  research: ResearchContribution,
  criteria: readonly Criteria[],
  slots: readonly CriteriaReviewerSlot[] = CRITERIA_REVIEWER_SLOTS,
): ContributionRuleResult {
  const { claim_id: claimId, criteria_id: criteriaId } = research.payload;
  const submittedAt = research.submitted_at;
  const submittedTime = parseTimestamp(submittedAt);
  if (submittedTime === null) {
    return { passed: false, reason: `research submitted_at is not a valid timestamp: ${submittedAt}` };
  }
  const cited = criteria.find((c) => c.id === criteriaId);
  if (!cited) return { passed: false, reason: `criteria ${criteriaId} not found` };
  if (cited.claim_id !== claimId) {
    return { passed: false, reason: `criteria ${criteriaId} belong to claim ${cited.claim_id}, not ${claimId}` };
  }
  const citedTime = parseTimestamp(cited.submitted_at);
  if (citedTime === null || citedTime >= submittedTime) {
    return { passed: false, reason: `criteria ${criteriaId} were submitted at ${cited.submitted_at}, not before the research at ${submittedAt}` };
  }
  if (!isCriteriaAcceptedAt(cited, submittedAt, slots)) {
    return { passed: false, reason: `criteria ${criteriaId} had not been accepted by the required reviewers before the research at ${submittedAt}` };
  }
  const replacement = criteria.find(
    (c) => c.claim_id === claimId && c.supersedes_criteria_id === criteriaId && isCriteriaAcceptedAt(c, submittedAt, slots),
  );
  if (replacement) {
    return { passed: false, reason: `criteria ${criteriaId} were replaced by accepted criteria ${replacement.id} before the research` };
  }
  return { passed: true, reason: null };
}

/**
 * Judge independence, recorded and not required: a contributor may judge a claim they extracted or
 * researched. This reports whether the judge did either, so the verdict's check results say so
 * (judge_independent_of_claim) and the claim's provenance can show it. A contributor extracted the
 * claim when they submitted any extraction of the claim's document, and researched it when they
 * submitted any research for the claim, whatever those contributions' own check results.
 * `contributions` may hold any contributions; only those for this claim and its document are used.
 * Contributors are compared by their exact `contributor` identifier.
 */
export function checkJudgeIndependence(
  verdict: VerdictContribution,
  claim: Claim,
  contributions: readonly Contribution[],
): ContributionRuleResult {
  if (verdict.payload.claim_id !== claim.id) {
    return { passed: false, reason: `verdict is for claim ${verdict.payload.claim_id}, not ${claim.id}` };
  }
  for (const contribution of contributions) {
    if (contribution.contributor !== verdict.contributor || contribution.id === verdict.id) continue;
    if (contribution.kind === "extraction" && contribution.payload.document_id === claim.document_id) {
      return { passed: false, reason: `judge ${verdict.contributor} extracted claims from document ${claim.document_id} in ${contribution.id}` };
    }
    if (contribution.kind === "research" && contribution.payload.claim_id === claim.id) {
      return { passed: false, reason: `judge ${verdict.contributor} researched claim ${claim.id} in ${contribution.id}` };
    }
  }
  return { passed: true, reason: null };
}

/** The steps of the pipeline that are done for one claim. */
export type ClaimStep = "extraction" | "criteria" | "research" | "verdict";

export const CLAIM_STEPS: readonly ClaimStep[] = ["extraction", "criteria", "research", "verdict"] as const;

/** Who did which steps on one claim. */
export interface ClaimProvenance {
  claim_id: string;
  /** Distinct contributors per step, sorted. Extraction lists everyone who extracted the claim's document. */
  steps: Record<ClaimStep, string[]>;
  /** Contributors who did more than one step on the claim, sorted by contributor, with their steps in CLAIM_STEPS order. */
  multi_step_contributors: { contributor: string; steps: ClaimStep[] }[];
  /** True when every one of the four steps has been done and one contributor alone did all of them. */
  one_contributor_did_every_step: boolean;
}

/** Steps done on a claim outside the contribution API: imported work, credited to the contributor it came from. */
export interface ImportedClaimSteps {
  contributor: string;
  steps: readonly ClaimStep[];
}

/**
 * Provenance of a claim: which contributors did which steps, and who did more than one. Counts
 * contributions from ordinary contributors whose checks did not fail; auditor re-runs and reviewer
 * slots are not steps of the claim. `contributions` may hold any contributions; only those for this
 * claim and its document are used. `imported` names steps that reached the record through an import
 * instead of a contribution, so the source of an import is listed like any contributor.
 */
export function claimProvenance(
  claim: Pick<Claim, "id" | "document_id">,
  contributions: readonly Contribution[],
  imported: readonly ImportedClaimSteps[] = [],
): ClaimProvenance {
  const sets: Record<ClaimStep, Set<string>> = { extraction: new Set(), criteria: new Set(), research: new Set(), verdict: new Set() };
  for (const { contributor, steps } of imported) {
    for (const step of steps) sets[step].add(contributor);
  }
  for (const contribution of contributions) {
    if (contribution.contributor_role === "auditor" || contribution.check_results.status === "failed") continue;
    if (contribution.kind === "extraction") {
      if (contribution.payload.document_id === claim.document_id) sets.extraction.add(contribution.contributor);
    } else if (contribution.kind === "criteria" || contribution.kind === "research" || contribution.kind === "verdict") {
      if (contribution.payload.claim_id === claim.id) sets[contribution.kind].add(contribution.contributor);
    }
  }
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const steps = Object.fromEntries(CLAIM_STEPS.map((step) => [step, [...sets[step]].sort(compare)])) as Record<ClaimStep, string[]>;
  const everyone = [...new Set(CLAIM_STEPS.flatMap((step) => steps[step]))].sort(compare);
  const multi = everyone
    .map((contributor) => ({ contributor, steps: CLAIM_STEPS.filter((step) => sets[step].has(contributor)) }))
    .filter((entry) => entry.steps.length > 1);
  return {
    claim_id: claim.id,
    steps,
    multi_step_contributors: multi,
    one_contributor_did_every_step: everyone.length === 1 && CLAIM_STEPS.every((step) => steps[step].length === 1),
  };
}
