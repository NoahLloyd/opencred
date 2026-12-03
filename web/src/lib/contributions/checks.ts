import { isSpotCheckAuditor, type Claim, type Contribution, type Criteria, type Document } from "@opencred/core";
import type { ContributionVerification, ContributionVerifier, VerifierRecords } from "@opencred/verifier";
import { criteriaForClaim, currentCriteria, isPublished, pooledEvidence, type ApiState } from "./state";

/** The verifier's record lookups, answered from the API state. */
export class StateVerifierRecords implements VerifierRecords {
  constructor(private readonly state: ApiState) {}

  async getDocument(id: string): Promise<Document | null> {
    return this.state.documents.get(id) ?? null;
  }

  async getClaim(id: string): Promise<Claim | null> {
    return this.state.claims.get(id) ?? null;
  }

  async listCriteriaForClaim(claimId: string): Promise<Criteria[]> {
    return criteriaForClaim(this.state, claimId);
  }

  async listContributionsForClaim(claim: Claim): Promise<Contribution[]> {
    return this.state.contributions
      .map((stored) => stored.contribution)
      .filter(
        (c) => (c.kind === "extraction" && c.payload.document_id === claim.document_id) || (c.kind === "research" && c.payload.claim_id === claim.id),
      );
  }
}

export interface ContributionCheckContext {
  verifier: ContributionVerifier;
  state: ApiState;
  /** Claims the contributor holds a judging assignment for. */
  assignedClaimIds: ReadonlySet<string>;
}

/**
 * Rules the API adds to the verifier's checks, which need the stored records: role separation and
 * blind random judging. An auditor's verdict is a spot-check re-run of a sampled claim, so the
 * judging rules for the open pipeline do not apply to it.
 */
function apiRuleErrors(contribution: Contribution, context: ContributionCheckContext): string[] {
  const { state } = context;
  const at = contribution.submitted_at;
  const errors: string[] = [];
  const priorByContributor = state.contributions
    .map((stored) => stored.contribution)
    .filter((c) => c.contributor === contribution.contributor && c.id !== contribution.id);

  if (contribution.kind === "criteria") {
    const supersedes = contribution.payload.supersedes_criteria_id;
    const replaced = supersedes ? state.criteria.get(supersedes) : undefined;
    if (replaced && replaced.claim_id !== contribution.payload.claim_id) {
      errors.push("criteria: supersedes criteria " + supersedes + " of claim " + replaced.claim_id + ", not " + contribution.payload.claim_id);
    }
  }

  if (contribution.kind === "criteria_review") {
    const { criteria_id: criteriaId } = contribution.payload;
    if (state.criteriaAuthors.get(criteriaId) === contribution.contributor) {
      errors.push("criteria review: " + contribution.contributor + " wrote criteria " + criteriaId + " and cannot review them");
    }
    if (priorByContributor.some((c) => c.kind === "criteria_review" && c.payload.criteria_id === criteriaId)) {
      errors.push("criteria review: " + contribution.contributor + " already reviewed criteria " + criteriaId);
    }
  }

  if (contribution.kind === "verdict" && !isSpotCheckAuditor(contribution)) {
    const { claim_id: claimId, criteria_id: criteriaId } = contribution.payload;
    const current = currentCriteria(state, claimId, at);
    if (!current || current.criteria.id !== criteriaId || !current.accepted) {
      errors.push("judging: criteria " + criteriaId + " are not the accepted current criteria of claim " + claimId);
    }
    if (isPublished(state, claimId, at)) errors.push("judging: claim " + claimId + " is already published");
    if (!context.assignedClaimIds.has(claimId)) {
      errors.push("judging: claim " + claimId + " was not assigned to " + contribution.contributor + "; take a judging assignment from GET /api/work");
    }
    if (priorByContributor.some((c) => c.kind === "verdict" && c.payload.claim_id === claimId && c.payload.criteria_id === criteriaId)) {
      errors.push("judging: " + contribution.contributor + " already judged claim " + claimId + " under criteria " + criteriaId);
    }
    const pool = new Set(pooledEvidence(state, claimId, at).map((item) => item.id));
    const outside = contribution.payload.evidence_used.filter((id) => !pool.has(id));
    if (outside.length > 0) errors.push("judging: evidence_used cites items outside the claim's verified evidence pool: " + outside.join(", "));
  }
  return errors;
}

/**
 * The one function every contribution's checks go through: the verifier's mechanical checks (schema,
 * archive and quote check, figure check, criteria before evidence, and a record of judge independence), then the
 * API's own rules. Any API rule failure fails the contribution and is explained in errors.
 */
export async function checkContribution(candidate: Record<string, unknown>, context: ContributionCheckContext): Promise<ContributionVerification> {
  const verification = await context.verifier.verify(candidate);
  if (!verification.contribution) return verification;
  const errors = apiRuleErrors(verification.contribution, context);
  if (errors.length === 0) return verification;
  const checkResults = {
    ...verification.check_results,
    status: "failed" as const,
    errors: [...(verification.check_results.errors ?? []), ...errors],
  };
  return { ...verification, check_results: checkResults, contribution: { ...verification.contribution, check_results: checkResults } };
}
