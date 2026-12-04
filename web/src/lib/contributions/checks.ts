import { isSpotCheckAuditor, type Claim, type Contribution, type Criteria, type Document } from "@opencred/core";
import type { ContributionVerification, ContributionVerifier, VerifierRecords } from "@opencred/verifier";
import { accountOf, claimIdFor, criteriaForClaim, currentCriteria, entersRecord, evidenceIdFor, pooledEvidence, type ApiState, type StoredContribution } from "./state";

/** The verifier's record lookups, answered from the API state. */
export class StateVerifierRecords implements VerifierRecords {
  /**
   * `submitter` is the account whose contribution is being checked. The verifier tells whether a judge
   * also extracted or researched the claim by comparing contributor names, so the submitter's earlier
   * work is handed to it under the submitter's present name: an account that changed its login is
   * still recorded as having judged its own work (judge_independent_of_claim).
   */
  constructor(
    private readonly state: ApiState,
    private readonly submitter?: { account: string; contributor: string },
  ) {}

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
    const { submitter } = this;
    return this.state.contributions
      .filter(
        ({ contribution: c }) => (c.kind === "extraction" && c.payload.document_id === claim.document_id) || (c.kind === "research" && c.payload.claim_id === claim.id),
      )
      .map((stored) =>
        submitter && accountOf(stored) === submitter.account && stored.contribution.contributor !== submitter.contributor
          ? { ...stored.contribution, contributor: submitter.contributor }
          : stored.contribution,
      );
  }
}

/**
 * True when an account may judge the claim without an assignment, because the claim or its evidence
 * is that account's own accepted work: an extraction of theirs produced this claim, or research of
 * theirs put at least one verified evidence item into the claim's pool under its current criteria.
 * `own` holds the account's stored contributions (compare accounts with accountOf, never by name).
 *
 * Nothing else grants it. Writing or reviewing the claim's criteria does not, nor does an extraction
 * of the claim's document that did not yield this claim (an empty one, one whose quotes failed, or
 * one that repeated a quote already on record), nor research whose quotes all failed or that was
 * done under criteria since replaced. Otherwise a contributor could pick the claims they judge by
 * submitting work that adds nothing to them.
 */
export function workedOnClaim(state: ApiState, own: readonly StoredContribution[], claimId: string, at: string): boolean {
  if (!state.claims.has(claimId)) return false;
  const current = currentCriteria(state, claimId, at);
  return own.some((stored) => {
    const c = stored.contribution;
    if (!entersRecord(stored)) return false;
    if (c.kind === "extraction") return c.payload.claims.some((_, index) => claimIdFor(c.id, index) === claimId);
    if (c.kind === "research") {
      return (
        current !== null &&
        c.payload.claim_id === claimId &&
        c.payload.criteria_id === current.criteria.id &&
        c.payload.evidence.some((_, index) => state.evidence.get(evidenceIdFor(c.id, index))?.claim_id === claimId)
      );
    }
    return false;
  });
}

export interface ContributionCheckContext {
  verifier: ContributionVerifier;
  state: ApiState;
  /** The submitting account's stable key (accountKeyOf): what "the same contributor" is decided by. */
  account: string;
  /** Claims the contributor holds a judging assignment for. */
  assignedClaimIds: ReadonlySet<string>;
}

/**
 * Rules the API adds to the verifier's checks, which need the stored records: role separation,
 * who may judge which claim, and that there is something to judge. An auditor's verdict is a
 * spot-check re-run of a sampled claim, so the judging rules for the open pipeline do not apply to it.
 * "The same contributor" is always the same account (context.account against accountOf), so an
 * account that changed its login is still held to one review and one verdict per model.
 */
function apiRuleErrors(contribution: Contribution, context: ContributionCheckContext): string[] {
  const { state } = context;
  const at = contribution.submitted_at;
  const errors: string[] = [];
  const ownStored = state.contributions.filter((stored) => accountOf(stored) === context.account && stored.contribution.id !== contribution.id);
  const priorByAccount = ownStored.map((stored) => stored.contribution);

  if (contribution.kind === "criteria") {
    const supersedes = contribution.payload.supersedes_criteria_id;
    const replaced = supersedes ? state.criteria.get(supersedes) : undefined;
    if (replaced && replaced.claim_id !== contribution.payload.claim_id) {
      errors.push("criteria: supersedes criteria " + supersedes + " of claim " + replaced.claim_id + ", not " + contribution.payload.claim_id);
    }
  }

  if (contribution.kind === "criteria_review") {
    const { criteria_id: criteriaId } = contribution.payload;
    if (state.criteriaAuthors.get(criteriaId) === context.account) {
      errors.push("criteria review: " + contribution.contributor + " wrote criteria " + criteriaId + " and cannot review them");
    }
    if (priorByAccount.some((c) => c.kind === "criteria_review" && c.payload.criteria_id === criteriaId)) {
      errors.push("criteria review: " + contribution.contributor + " already reviewed criteria " + criteriaId);
    }
  }

  if (contribution.kind === "verdict" && !isSpotCheckAuditor(contribution)) {
    const { claim_id: claimId, criteria_id: criteriaId } = contribution.payload;
    const current = currentCriteria(state, claimId, at);
    const pool = new Set(pooledEvidence(state, claimId, at).map((item) => item.id));
    if (!current || current.criteria.id !== criteriaId || !current.accepted) {
      errors.push("judging: criteria " + criteriaId + " are not the accepted current criteria of claim " + claimId);
    } else {
      // A verdict needs something to judge: verified evidence in the pool, and a claim that is due.
      // GET /api/work lists a claim for judging only once both hold; the same is enforced here.
      if (pool.size === 0) {
        errors.push(
          "judging: claim " + claimId + " has no verified evidence in its pool under criteria " + criteriaId +
            ", so there is nothing to judge yet; it needs research first (GET /api/work, claims_needing_research)",
        );
      }
      if (current.criteria.judge_at > at.slice(0, 10)) {
        errors.push(
          "judging: claim " + claimId + " is not due: criteria " + criteriaId + " set judge_at " + current.criteria.judge_at +
            ", and the verdict was submitted on " + at.slice(0, 10) + "; judge it on or after that date",
        );
      }
    }
    // A published claim stays open to further verdicts: it publishes on its first and gains judges after.
    // A contributor whose own accepted work the claim or its pooled evidence is may judge it without an
    // assignment (workedOnClaim), so one contributor can take a claim end to end; anyone else judges by
    // assignment.
    if (!context.assignedClaimIds.has(claimId) && !workedOnClaim(state, ownStored, claimId, at)) {
      errors.push(
        "judging: claim " + claimId + " was not assigned to " + contribution.contributor +
          "; take a judging assignment from GET /api/work, or judge a claim that your own accepted extraction produced" +
          " or whose evidence pool holds a verified item from your own accepted research under its current criteria",
      );
    }
    // The judge is the model: an account may run several models on a claim, one verdict per model.
    const model = contribution.model.trim().toLowerCase();
    if (priorByAccount.some((c) => c.kind === "verdict" && c.check_results.status !== "failed" && c.payload.claim_id === claimId && c.payload.criteria_id === criteriaId && c.model.trim().toLowerCase() === model)) {
      errors.push("judging: " + contribution.contributor + " already judged claim " + claimId + " under criteria " + criteriaId + " with model " + contribution.model);
    }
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
