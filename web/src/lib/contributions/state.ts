import {
  claimProvenance,
  criteriaReviewerSlotFor,
  criteriaSlotDecisions,
  decidePublication,
  isCriteriaAcceptedAt,
  isSpotCheckAuditor,
  type Claim,
  type ClaimProvenance,
  type Contribution,
  type Criteria,
  type CriteriaReview,
  type Document,
  type EvidenceItem,
  type Person,
  type PublicationDecision,
  type PublicationJudgement,
} from "@opencred/core";
import type { QuoteCheckTarget } from "@opencred/verifier";
import type { ContributorIdentity } from "./auth";
import type { SeedRecords } from "./seed";
import type { RecordStore } from "./store";

/** A contribution as stored: the core record, how its contributor was identified, and which archived text each quote was checked against. */
export interface StoredContribution {
  contribution: Contribution;
  identity: ContributorIdentity;
  quote_targets: QuoteCheckTarget[];
}

/** Everything the API reads, assembled from the seed records and the record store. */
export interface ApiState {
  persons: Map<string, Person>;
  documents: Map<string, Document>;
  claims: Map<string, Claim>;
  /** Criteria records with their reviews, seed and contributed. */
  criteria: Map<string, Criteria>;
  /** Who wrote each criteria record: the contributor, or the import source for seed records. */
  criteriaAuthors: Map<string, string>;
  evidence: Map<string, EvidenceItem>;
  /** Every stored contribution, oldest first. */
  contributions: StoredContribution[];
  /** Criteria records by claim id. */
  criteriaByClaim: Map<string, Criteria[]>;
  /** Research and verdict contributions that enter the record, by claim id, oldest first. */
  workByClaim: Map<string, StoredContribution[]>;
}

/** The part of a contribution id after "ct_", shared by the records derived from it. */
export function contributionSuffix(contributionId: string): string {
  return contributionId.replace(/^ct_/, "");
}

export function criteriaIdFor(contributionId: string): string {
  return "cr_" + contributionSuffix(contributionId);
}

export function evidenceIdFor(contributionId: string, index: number): string {
  return "e_" + contributionSuffix(contributionId) + "_" + index;
}

export function claimIdFor(contributionId: string, index: number): string {
  return "c_" + contributionSuffix(contributionId) + "_" + index;
}

/**
 * True when a contribution adds to the record: its checks did not fail and it is not an auditor's
 * spot-check re-run, which is compared with the originals but never enters the evidence pool,
 * judging panels, criteria or scores. The one auditor contribution that does count is a reviewer
 * slot's criteria review (reviewerSlotOf), which loadState reads separately.
 */
export function entersRecord(stored: StoredContribution): boolean {
  return stored.contribution.check_results.status !== "failed" && !isSpotCheckAuditor(stored.contribution);
}

/**
 * The reviewer slot a stored contribution fills, or null: a criteria review whose checks did not
 * fail, from the auditor account that holds a slot (CRITERIA_REVIEWER_SLOTS). Auditor accounts are
 * identified by their server-configured key, so the account name can be relied on.
 */
export function reviewerSlotOf(stored: StoredContribution): string | null {
  const { contribution } = stored;
  if (contribution.kind !== "criteria_review" || contribution.check_results.status === "failed" || !isSpotCheckAuditor(contribution)) return null;
  return criteriaReviewerSlotFor(contribution.contributor)?.id ?? null;
}

/** Required reviewer slots that have not yet reviewed the criteria, by slot id. */
export function awaitingReviewers(criteria: Criteria, at: string): string[] {
  return criteriaSlotDecisions(criteria, at)
    .filter(({ slot, decision }) => slot.required && decision === null)
    .map(({ slot }) => slot.id);
}

async function readAll<T>(store: RecordStore, prefix: string): Promise<T[]> {
  const keys = (await store.list(prefix)).filter((key) => key.endsWith(".json"));
  const bodies = await Promise.all(keys.map((key) => store.read(key)));
  return bodies.filter((body): body is string => body !== null).map((body) => JSON.parse(body) as T);
}

function byId<T extends { id: string }>(records: Iterable<T>): Map<string, T> {
  return new Map([...records].map((record) => [record.id, record]));
}

export async function loadState(store: RecordStore, seed: SeedRecords): Promise<ApiState> {
  const [persons, documents, claims, evidence, contributions] = await Promise.all([
    readAll<Person>(store, "persons/"),
    readAll<Document>(store, "documents/"),
    readAll<Claim>(store, "claims/"),
    readAll<EvidenceItem>(store, "evidence/"),
    readAll<StoredContribution>(store, "contributions/"),
  ]);
  contributions.sort((a, b) => {
    const time = Date.parse(a.contribution.submitted_at) - Date.parse(b.contribution.submitted_at);
    return time !== 0 ? time : a.contribution.id < b.contribution.id ? -1 : 1;
  });

  const criteria = byId(seed.criteria.map((record) => ({ ...record, reviews: [...record.reviews] })));
  const criteriaAuthors = new Map<string, string>(seed.criteria.map((record) => [record.id, record.origin?.source ?? "opencred"]));
  for (const stored of contributions) {
    const contribution = stored.contribution;
    const slot = reviewerSlotOf(stored);
    if (!entersRecord(stored) && slot === null) continue;
    if (contribution.kind === "criteria") {
      const id = criteriaIdFor(contribution.id);
      const record: Criteria = {
        id,
        claim_id: contribution.payload.claim_id,
        grade_standards: contribution.payload.grade_standards,
        judge_at: contribution.payload.judge_at,
        evidence_needed: contribution.payload.evidence_needed,
        submitted_at: contribution.submitted_at,
        reviews: [],
        supersedes_criteria_id: contribution.payload.supersedes_criteria_id ?? null,
        method_version: contribution.method_version,
      };
      criteria.set(id, record);
      criteriaAuthors.set(id, contribution.contributor);
    }
    if (contribution.kind === "criteria_review") {
      const review: CriteriaReview = {
        id: "rv_" + contributionSuffix(contribution.id),
        reviewer: contribution.contributor,
        decision: contribution.payload.decision,
        notes: contribution.payload.notes,
        submitted_at: contribution.submitted_at,
        contribution_id: contribution.id,
        ...(slot !== null ? { reviewer_slot: slot } : {}),
      };
      criteria.get(contribution.payload.criteria_id)?.reviews.push(review);
    }
  }

  const criteriaByClaim = new Map<string, Criteria[]>();
  for (const record of criteria.values()) {
    const list = criteriaByClaim.get(record.claim_id);
    if (list) list.push(record);
    else criteriaByClaim.set(record.claim_id, [record]);
  }
  const workByClaim = new Map<string, StoredContribution[]>();
  for (const stored of contributions) {
    const contribution = stored.contribution;
    if (!entersRecord(stored) || (contribution.kind !== "research" && contribution.kind !== "verdict")) continue;
    const list = workByClaim.get(contribution.payload.claim_id);
    if (list) list.push(stored);
    else workByClaim.set(contribution.payload.claim_id, [stored]);
  }

  return {
    persons: byId([...seed.persons, ...persons]),
    documents: byId([...seed.documents, ...documents]),
    claims: byId([...seed.claims, ...claims]),
    criteria,
    criteriaAuthors,
    evidence: byId(evidence),
    contributions,
    criteriaByClaim,
    workByClaim,
  };
}

export function criteriaForClaim(state: ApiState, claimId: string): Criteria[] {
  return state.criteriaByClaim.get(claimId) ?? [];
}

/**
 * The criteria a claim is currently worked under at a given time: among its criteria records not
 * replaced by an accepted successor, an accepted one if any, otherwise the latest proposal. A pending
 * proposal never resets the claim (see checkCriteriaBeforeEvidence in @opencred/core).
 */
export function currentCriteria(state: ApiState, claimId: string, at: string): { criteria: Criteria; accepted: boolean } | null {
  const records = criteriaForClaim(state, claimId);
  const live = records.filter(
    (record) => !records.some((other) => other.supersedes_criteria_id === record.id && isCriteriaAcceptedAt(other, at)),
  );
  const ranked = live
    .map((record) => ({ criteria: record, accepted: isCriteriaAcceptedAt(record, at) }))
    .sort((a, b) => Number(b.accepted) - Number(a.accepted) || Date.parse(b.criteria.submitted_at) - Date.parse(a.criteria.submitted_at));
  return ranked[0] ?? null;
}

/** Accepted research contributions for a claim under the given criteria. */
export function researchFor(state: ApiState, claimId: string, criteriaId: string) {
  return (state.workByClaim.get(claimId) ?? []).filter(
    (stored) => stored.contribution.kind === "research" && stored.contribution.payload.criteria_id === criteriaId,
  );
}

/** The verified evidence every judge of a claim sees: verified items from accepted research under the current criteria. */
export function pooledEvidence(state: ApiState, claimId: string, at: string): EvidenceItem[] {
  const current = currentCriteria(state, claimId, at);
  if (!current) return [];
  const items: EvidenceItem[] = [];
  for (const stored of researchFor(state, claimId, current.criteria.id)) {
    if (stored.contribution.kind !== "research") continue;
    stored.contribution.payload.evidence.forEach((_, index) => {
      const item = state.evidence.get(evidenceIdFor(stored.contribution.id, index));
      if (item) items.push(item);
    });
  }
  return items;
}

/** A judge is a contributor running a model; the publication rule compares model names trimmed and lower-cased. */
export function judgeKey(contributor: string, model: string): string {
  return JSON.stringify([contributor, model.trim().toLowerCase()]);
}

/** Accepted verdict contributions for a claim under the given criteria, as the publication rule reads them. */
export function judgementsFor(state: ApiState, claimId: string, criteriaId: string): PublicationJudgement[] {
  const judgements: PublicationJudgement[] = [];
  // One verdict per contributor and model: the earliest stored one counts. submitContribution refuses a
  // second, but a stored duplicate (two requests racing) must never stop the record from loading.
  const judges = new Set<string>();
  for (const stored of state.workByClaim.get(claimId) ?? []) {
    const contribution = stored.contribution;
    if (contribution.kind !== "verdict" || contribution.payload.criteria_id !== criteriaId) continue;
    const judge = judgeKey(contribution.contributor, contribution.model);
    if (judges.has(judge)) continue;
    judges.add(judge);
    judgements.push({ id: contribution.id, contributor: contribution.contributor, model: contribution.model, grade: contribution.payload.grade });
  }
  return judgements;
}

/** The publication rule applied to a claim's current panel, or null when the claim has no criteria. */
export function publicationFor(state: ApiState, claimId: string, at: string): PublicationDecision | null {
  const current = currentCriteria(state, claimId, at);
  if (!current) return null;
  return decidePublication(judgementsFor(state, claimId, current.criteria.id));
}

export function isPublished(state: ApiState, claimId: string, at: string): boolean {
  return publicationFor(state, claimId, at)?.status === "published";
}

/**
 * Who did which steps on a claim: its document's extractors, its criteria writers, and the
 * researchers and judges under its current criteria's claim. Judges are named only once the claim
 * has published, so the provenance never shows who is on an open panel.
 */
export function provenanceFor(state: ApiState, claim: Claim, at: string): ClaimProvenance {
  const published = isPublished(state, claim.id, at);
  const contributions = state.contributions
    .map((stored) => stored.contribution)
    .filter((c) => published || c.kind !== "verdict");
  return claimProvenance(claim, contributions);
}

