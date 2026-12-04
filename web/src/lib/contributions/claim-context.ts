import type { Claim, Criteria, Document, Person } from "@opencred/core";
import { CANONICAL_URL } from "../site";
import type { ApiContext, ApiResult } from "./service";
import { criteriaForClaim, currentCriteria, isPublished, loadState, pooledEvidence, provenanceFor } from "./state";

/** The person and document a claim points at, as much of each as a step needs to be written. */
function personView(person: Person | undefined) {
  if (!person) return null;
  return {
    id: person.id,
    slug: person.slug,
    name: person.name,
    kind: person.kind,
    role: person.role ?? null,
    description: person.description ?? null,
    aliases: person.aliases ?? [],
    public_links: person.public_links,
  };
}

function documentView(document: Document | undefined) {
  if (!document) return null;
  return {
    id: document.id,
    url: document.url,
    title: document.title,
    publisher: document.publisher ?? null,
    published_at: document.published_at ?? null,
    archive_status: document.archive_status ?? "archived",
  };
}

/** A claim's record fields, without opencred's own quote-check bookkeeping. */
function claimView(claim: Claim) {
  return {
    id: claim.id,
    person_id: claim.person_id,
    document_id: claim.document_id,
    quote: claim.quote,
    context: claim.context,
    proposition: claim.proposition,
    claim_type: claim.claim_type,
    said_on: claim.said_on,
    due_date: claim.due_date,
    stated_probability: claim.stated_probability,
    hedging: claim.hedging,
    topic: claim.topic,
    intake_kind: claim.intake_kind,
  };
}

function criteriaView(criteria: Criteria) {
  return {
    id: criteria.id,
    claim_id: criteria.claim_id,
    grade_standards: criteria.grade_standards,
    judge_at: criteria.judge_at,
    evidence_needed: criteria.evidence_needed,
    supersedes_criteria_id: criteria.supersedes_criteria_id ?? null,
    submitted_at: criteria.submitted_at,
    summary: criteria.summary ?? null,
  };
}

/**
 * GET /api/claims/[id]: everything a contributor's agent needs to write one step's task for a claim —
 * the claim, the person and document it comes from, the criteria in force and every earlier version
 * with the review notes on it, and which pages the evidence pool already holds. Verdicts and their
 * grades are never included, so a judge reads the claim and the evidence, not another judge's answer.
 */
export async function getClaimContext(context: ApiContext, claimId: string): Promise<ApiResult> {
  const state = await loadState(context.store, await context.seed());
  const claim = state.claims.get(claimId);
  if (!claim) return { status: 404, body: { error: "Claim not found", claim_id: claimId } };
  const at = context.clock.now().toISOString();
  const current = currentCriteria(state, claimId, at);
  const pool = pooledEvidence(state, claimId, at);
  const history = criteriaForClaim(state, claimId)
    .slice()
    .sort((a, b) => (a.submitted_at < b.submitted_at ? -1 : a.submitted_at > b.submitted_at ? 1 : 0))
    .map((criteria) => ({
      ...criteriaView(criteria),
      accepted: criteria.id === current?.criteria.id && current.accepted,
      reviews: criteria.reviews.map((review) => ({
        reviewer: review.reviewer,
        decision: review.decision,
        notes: review.notes,
        submitted_at: review.submitted_at,
        ...(review.reviewer_slot ? { reviewer_slot: review.reviewer_slot } : {}),
      })),
    }));
  const person = state.persons.get(claim.person_id);
  return {
    status: 200,
    body: {
      generated_at: at,
      claim_url: `${CANONICAL_URL}/c/${encodeURIComponent(claim.id)}`,
      person_url: person ? `${CANONICAL_URL}/${person.slug}` : null,
      claim: claimView(claim),
      person: personView(person),
      document: documentView(state.documents.get(claim.document_id)),
      criteria: current ? { ...criteriaView(current.criteria), accepted: current.accepted } : null,
      criteria_history: history,
      evidence_pool: { count: pool.length, urls: [...new Set(pool.map((item) => item.url))] },
      published: isPublished(state, claimId, at),
      provenance: provenanceFor(state, claim, at),
    },
  };
}
