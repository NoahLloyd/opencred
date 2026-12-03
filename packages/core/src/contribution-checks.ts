import type { Claim, Contribution, Criteria, ResearchContribution, VerdictContribution } from "./generated/types.js";

/**
 * Accepting reviews a criteria record needs before its claim takes evidence. How much review criteria
 * need is an open question in the method; one accepting review that outnumbers the revise and reject
 * reviews is the first proposal.
 */
export const CRITERIA_MIN_ACCEPTED_REVIEWS = 1;

/** Outcome of a contribution rule check: passed, or failed with a reason. */
export interface ContributionRuleResult {
  passed: boolean;
  reason: string | null;
}

function parseTimestamp(value: string): number | null {
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

/**
 * True when the criteria were accepted by review strictly before `at`: counting only reviews dated
 * after the criteria and before `at`, accepting reviews number at least `minAcceptedReviews` and
 * outnumber the revise and reject reviews.
 */
export function isCriteriaAcceptedAt(
  criteria: Criteria,
  at: string,
  minAcceptedReviews: number = CRITERIA_MIN_ACCEPTED_REVIEWS,
): boolean {
  const atTime = parseTimestamp(at);
  const criteriaTime = parseTimestamp(criteria.submitted_at);
  if (atTime === null || criteriaTime === null || criteriaTime >= atTime) return false;
  let accepted = 0;
  let notAccepted = 0;
  for (const review of criteria.reviews) {
    const reviewTime = parseTimestamp(review.submitted_at);
    if (reviewTime === null || reviewTime < criteriaTime || reviewTime >= atTime) continue;
    if (review.decision === "accept") accepted++;
    else notAccepted++;
  }
  return accepted >= minAcceptedReviews && accepted > notAccepted;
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
  minAcceptedReviews: number = CRITERIA_MIN_ACCEPTED_REVIEWS,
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
  if (!isCriteriaAcceptedAt(cited, submittedAt, minAcceptedReviews)) {
    return { passed: false, reason: `criteria ${criteriaId} had not been accepted by review before the research at ${submittedAt}` };
  }
  const replacement = criteria.find(
    (c) => c.claim_id === claimId && c.supersedes_criteria_id === criteriaId && isCriteriaAcceptedAt(c, submittedAt, minAcceptedReviews),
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
