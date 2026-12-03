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
  /** When true, criteria are not accepted until this slot has accepted them. */
  required: boolean;
}

/**
 * The reviewer slots in force. Etak Labs, as the first external auditor, runs a low-cost model over
 * every criteria record against the published rubric, leniently: it turns criteria back only for
 * obvious manipulation, vagueness or slant.
 */
export const CRITERIA_REVIEWER_SLOTS: readonly CriteriaReviewerSlot[] = [
  {
    id: "etak-labs",
    label: "Etak Labs automated rubric review",
    kind: "automated",
    prompt: "agent/prompts/criteria_rubric_review.md",
    required: true,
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
 * True when the criteria were accepted strictly before `at`: every required reviewer slot's latest
 * review, dated after the criteria and before `at`, accepts them. Reviews from other contributors
 * are recorded with the criteria and shown, and do not decide acceptance.
 */
export function isCriteriaAcceptedAt(criteria: Criteria, at: string, slots: readonly CriteriaReviewerSlot[] = CRITERIA_REVIEWER_SLOTS): boolean {
  const atTime = parseTimestamp(at);
  const criteriaTime = parseTimestamp(criteria.submitted_at);
  if (atTime === null || criteriaTime === null || criteriaTime >= atTime) return false;
  const required = criteriaSlotDecisions(criteria, at, slots).filter(({ slot }) => slot.required);
  return required.length > 0 && required.every(({ decision }) => decision === "accept");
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
 * Judge independence: a judge never judges a claim they extracted or researched. A contributor
 * extracted the claim when they submitted any extraction of the claim's document, and researched it
 * when they submitted any research for the claim, whatever those contributions' own check results.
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
