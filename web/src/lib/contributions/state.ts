import {
  claimProvenance,
  criteriaReviewerSlotFor,
  criteriaSlotDecisions,
  decidePublication,
  documentExtractionProgress,
  isCriteriaAcceptedAt,
  isSpotCheckAuditor,
  verifiedExtractionQuotes,
  type Claim,
  type ClaimProvenance,
  type ClaimStep,
  type Contribution,
  type Criteria,
  type CriteriaReview,
  type Document,
  type DocumentExtractionEntry,
  type EvidenceItem,
  type ImportedClaimSteps,
  type Person,
  type PublicationDecision,
  type PublicationJudgement,
  type Verdict,
} from "@opencred/core";
import type { QuoteCheckTarget } from "@opencred/verifier";
import { accountKeyOf, type ContributorIdentity } from "./auth";
import { RecordCache, type CachedPrefix } from "./record-cache";
import { isPlainObject, readJsonRecords, recordWithId, type RecordShape } from "./records";
import { IMPORTED_CONTRIBUTOR, IMPORTED_VERDICT_MODEL, type SeedRecords } from "./seed";
import { isCacheableStore, processShared, type CacheableRecordStore, type RecordStore } from "./store";

/** A contribution as stored: the core record, how its contributor was identified, and which archived text each quote was checked against. */
export interface StoredContribution {
  contribution: Contribution;
  identity: ContributorIdentity;
  quote_targets: QuoteCheckTarget[];
}

/**
 * The imported work in the seed, indexed. It is Etak Labs' contribution and counts like any
 * contributor's: its extraction of each imported document, its criteria and its verdicts. None of it
 * is a stored contribution, so it is never drawn for a spot check and never counts against a rate limit.
 */
export interface ImportedWork {
  /** Ids of the imported claims. */
  claimIds: ReadonlySet<string>;
  /** Ids of the claims that have imported criteria. */
  criteriaClaimIds: ReadonlySet<string>;
  /** The imported verdict of each claim that has one. */
  verdicts: ReadonlyMap<string, Verdict>;
  /**
   * The full extraction of each imported document that has claims, as the completeness rule reads it.
   * Its quotes are the imported claims' quotes: Etak Labs' extraction, which opencred has not re-checked.
   */
  extractions: ReadonlyMap<string, DocumentExtractionEntry>;
}

const importedWorkBySeed = new WeakMap<SeedRecords, ImportedWork>();

/** The seed's imported work, indexed once per seed (the seed is read once per server instance). */
export function importedWork(seed: SeedRecords): ImportedWork {
  const known = importedWorkBySeed.get(seed);
  if (known) return known;
  const quotes = new Map<string, string[]>();
  for (const claim of seed.claims) {
    const list = quotes.get(claim.document_id);
    if (list) list.push(claim.quote);
    else quotes.set(claim.document_id, [claim.quote]);
  }
  const work: ImportedWork = {
    claimIds: new Set(seed.claims.map((claim) => claim.id)),
    criteriaClaimIds: new Set(seed.criteria.map((record) => record.claim_id)),
    verdicts: new Map(seed.verdicts.map((verdict) => [verdict.claim_id, verdict])),
    extractions: new Map(
      [...quotes].map(([documentId, verified]) => [documentId, { contributor: IMPORTED_CONTRIBUTOR, intake_kind: "document_extraction", verified_quotes: verified }]),
    ),
  };
  importedWorkBySeed.set(seed, work);
  return work;
}

/** Everything the API reads, assembled from the seed records and the record store. */
export interface ApiState {
  persons: Map<string, Person>;
  documents: Map<string, Document>;
  claims: Map<string, Claim>;
  /** Criteria records with their reviews, seed and contributed. */
  criteria: Map<string, Criteria>;
  /** Who wrote each criteria record, as an account key (accountOf): the contributor's, or Etak Labs' (IMPORTED_ACCOUNT) for imported records. */
  criteriaAuthors: Map<string, string>;
  evidence: Map<string, EvidenceItem>;
  /** Every stored contribution, oldest first. */
  contributions: StoredContribution[];
  /** Criteria records by claim id. */
  criteriaByClaim: Map<string, Criteria[]>;
  /** Research and verdict contributions that enter the record, by claim id, oldest first. */
  workByClaim: Map<string, StoredContribution[]>;
  /** The imported work that counts as Etak Labs' contribution. */
  imported: ImportedWork;
}

/**
 * The account a stored contribution came from, as a stable key (accountKeyOf): the same for all of
 * one GitHub account's work, whatever its login was at the time. Two contributions are one
 * contributor's when these keys are equal; the `contributor` name is only what is shown.
 */
export function accountOf(stored: Pick<StoredContribution, "identity"> & { contribution: Pick<Contribution, "contributor"> }): string {
  return accountKeyOf(stored.contribution.contributor, stored.identity);
}

/** The account key the imported work counts under: Etak Labs' auditor account. */
export const IMPORTED_ACCOUNT = accountKeyOf(IMPORTED_CONTRIBUTOR, null);

/**
 * Every stored contribution, oldest first, with its contributor given as the latest name its account
 * contributed under. An account that changed its login is then one contributor wherever names are
 * compared (the claim's provenance), and is shown under one name.
 */
export function contributionsByAccountName(state: ApiState): Contribution[] {
  const latest = new Map<string, string>();
  for (const stored of state.contributions) latest.set(accountOf(stored), stored.contribution.contributor);
  return state.contributions.map((stored) => {
    const name = latest.get(accountOf(stored)) ?? stored.contribution.contributor;
    return name === stored.contribution.contributor ? stored.contribution : { ...stored.contribution, contributor: name };
  });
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

/**
 * Required reviewer slots that have not yet reviewed the criteria, by slot id. No slot is required
 * today (CRITERIA_REVIEWER_SLOTS), so this is empty: criteria wait for one review from any account
 * other than their author's, not for a slot.
 */
export function awaitingReviewers(criteria: Criteria, at: string): string[] {
  return criteriaSlotDecisions(criteria, at)
    .filter(({ slot, decision }) => slot.required && decision === null)
    .map(({ slot }) => slot.id);
}

/**
 * Reviewer slots, required or optional, that have not yet reviewed the criteria, by slot id. A slot's
 * account reads this to find the criteria it can still review; nothing waits for an optional slot.
 */
export function openReviewerSlots(criteria: Criteria, at: string): string[] {
  return criteriaSlotDecisions(criteria, at)
    .filter(({ decision }) => decision === null)
    .map(({ slot }) => slot.id);
}

/**
 * True when the criteria were turned back: not accepted at `at`, with a revise or reject review on
 * record. Their claim needs a new criteria version, which supersedes them once it is accepted.
 */
export function isCriteriaTurnedBack(criteria: Criteria, at: string): boolean {
  return criteria.reviews.some((review) => review.decision !== "accept") && !isCriteriaAcceptedAt(criteria, at);
}

function byId<T extends { id: string }>(records: Iterable<T>): Map<string, T> {
  return new Map([...records].map((record) => [record.id, record]));
}

/** The stored records the state is assembled from, each list in key order. */
export interface StoredRecords {
  persons: readonly Person[];
  documents: readonly Document[];
  claims: readonly Claim[];
  evidence: readonly EvidenceItem[];
  contributions: readonly StoredContribution[];
}

/** A stored contribution with the fields the state reads: enough to sort it and to tell what it is. */
const STORED_CONTRIBUTION: RecordShape<StoredContribution> = {
  what: "stored contribution",
  accepts: (value): value is StoredContribution => {
    if (!isPlainObject(value) || !isPlainObject(value.contribution)) return false;
    const c = value.contribution;
    return (
      typeof c.id === "string" &&
      typeof c.kind === "string" &&
      typeof c.contributor === "string" &&
      typeof c.submitted_at === "string" &&
      !Number.isNaN(Date.parse(c.submitted_at)) &&
      isPlainObject(c.check_results) &&
      isPlainObject(c.payload)
    );
  },
};

const PERSON = recordWithId<Person>("person record");
const DOCUMENT = recordWithId<Document>("document record");
const CLAIM = recordWithId<Claim>("claim record");
const EVIDENCE = recordWithId<EvidenceItem>("evidence item record");

/**
 * The prefixes the state is read from. Documents are replaced as they are archived and extracted;
 * people are created once today, and are watched for replacement all the same because there are
 * few of them. Claims, evidence items and contributions are created once and never replaced.
 */
const STATE_PREFIXES: readonly CachedPrefix[] = [
  { prefix: "persons/", shape: PERSON, replaceable: true },
  { prefix: "documents/", shape: DOCUMENT, replaceable: true },
  { prefix: "claims/", shape: CLAIM, replaceable: false },
  { prefix: "evidence/", shape: EVIDENCE, replaceable: false },
  { prefix: "contributions/", shape: STORED_CONTRIBUTION, replaceable: false },
];

/** Accepted extraction contributions as the completeness rule reads them, by document id, oldest first. */
export function extractionEntriesByDocument(contributions: readonly StoredContribution[]): Map<string, DocumentExtractionEntry[]> {
  const byDocument = new Map<string, DocumentExtractionEntry[]>();
  for (const stored of contributions) {
    const c = stored.contribution;
    if (!entersRecord(stored) || c.kind !== "extraction") continue;
    const list = byDocument.get(c.payload.document_id) ?? [];
    list.push({ contributor: c.contributor, intake_kind: c.payload.intake_kind, verified_quotes: verifiedExtractionQuotes(c) });
    byDocument.set(c.payload.document_id, list);
  }
  return byDocument;
}

/**
 * A document's extractions: Etak Labs' imported one first, when the document came with imported
 * claims, then the contributed ones.
 */
export function documentExtractions(imported: ImportedWork, contributed: ReadonlyMap<string, DocumentExtractionEntry[]>, documentId: string): DocumentExtractionEntry[] {
  const fromImport = imported.extractions.get(documentId);
  const own = contributed.get(documentId) ?? [];
  return fromImport ? [fromImport, ...own] : own;
}

/**
 * A stored document with extraction_complete set from the completeness rule as it stands today
 * (documentExtractionProgress in @opencred/core) and the extractions on record, whatever flag the
 * stored record carries. That flag was written when the document was last saved, under the rule of
 * that day: under an earlier rule one empty full extraction completed a document, and a flag set
 * then would otherwise keep the document off the extraction list, and its single-submission claims
 * in the scores, for good. Seed documents that the store does not hold are left as imported.
 */
function withCurrentCompleteness(document: Document, imported: ImportedWork, contributed: ReadonlyMap<string, DocumentExtractionEntry[]>): Document {
  const complete = documentExtractionProgress({ id: document.id, extraction_complete: false }, documentExtractions(imported, contributed, document.id)).complete;
  return (document.extraction_complete ?? false) === complete ? document : { ...document, extraction_complete: complete };
}

/**
 * The API state from the seed and the stored records. Nothing is read here, and neither the seed
 * nor the stored records are changed: a record that differs from what was stored is a copy.
 */
export function assembleState(seed: SeedRecords, records: StoredRecords): ApiState {
  // Oldest first, by submission time and then id. The time is parsed once per contribution, not once per comparison.
  const contributions = records.contributions
    .map((stored) => ({ stored, time: Date.parse(stored.contribution.submitted_at) }))
    .sort((a, b) => a.time - b.time || (a.stored.contribution.id < b.stored.contribution.id ? -1 : 1))
    .map(({ stored }) => stored);

  // Seed records are shared between requests and never changed: a review of one replaces the map entry with a copy.
  const criteria = byId(seed.criteria);
  const criteriaAuthors = new Map<string, string>(seed.criteria.map((record) => [record.id, IMPORTED_ACCOUNT]));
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
      criteriaAuthors.set(id, accountOf(stored));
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
      const reviewed = criteria.get(contribution.payload.criteria_id);
      if (reviewed) criteria.set(reviewed.id, { ...reviewed, reviews: [...reviewed.reviews, review] });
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

  const imported = importedWork(seed);
  const contributedExtractions = extractionEntriesByDocument(contributions);
  const documents = byId([...seed.documents, ...records.documents.map((document) => withCurrentCompleteness(document, imported, contributedExtractions))]);
  return {
    persons: byId([...seed.persons, ...records.persons]),
    documents,
    claims: byId([...seed.claims, ...records.claims]),
    criteria,
    criteriaAuthors,
    evidence: byId(records.evidence),
    contributions,
    criteriaByClaim,
    workByClaim,
    imported,
  };
}

/** Every stored record the state reads, straight from the store: each file is read and parsed. */
export async function readStoredRecords(store: RecordStore): Promise<StoredRecords> {
  const [persons, documents, claims, evidence, contributions] = await Promise.all([
    readJsonRecords(store, "persons/", PERSON),
    readJsonRecords(store, "documents/", DOCUMENT),
    readJsonRecords(store, "claims/", CLAIM),
    readJsonRecords(store, "evidence/", EVIDENCE),
    readJsonRecords(store, "contributions/", STORED_CONTRIBUTION),
  ]);
  return { persons, documents, claims, evidence, contributions };
}

/** The cached records of one store and the state last assembled from them. */
interface StateCache {
  records: RecordCache;
  seed: SeedRecords | null;
  version: string;
  state: ApiState | null;
}

/** Most stores cached at once. Production has one; tests open a new directory each. */
const MAX_CACHED_STORES = 8;

/** State caches by store id, least recently used first, shared by every copy of this module in the process. */
const stateCaches = processShared("state.caches", () => new Map<string, StateCache>());

function stateCacheFor(store: CacheableRecordStore): StateCache {
  let cache = stateCaches.get(store.id);
  if (cache) stateCaches.delete(store.id);
  else cache = { records: new RecordCache(store, STATE_PREFIXES), seed: null, version: "", state: null };
  stateCaches.set(store.id, cache);
  if (stateCaches.size > MAX_CACHED_STORES) {
    const [oldest, dropped] = stateCaches.entries().next().value as [string, StateCache];
    stateCaches.delete(oldest);
    dropped.records.close();
  }
  return cache;
}

/**
 * The API state: the seed records with everything the store holds. For a store that can say what
 * changed (the file system store), the parsed records and the assembled state are kept in memory
 * for the life of the process: each call asks the store what changed (RecordCache), reads only
 * those records, and assembles the state again only when something did. Any other store is read
 * in full on every call.
 *
 * The state returned is shared between requests. Read it; to change it (as materialize does while
 * it writes a contribution's records), work on forkState's copy.
 */
export async function loadState(store: RecordStore, seed: SeedRecords): Promise<ApiState> {
  if (!isCacheableStore(store)) return assembleState(seed, await readStoredRecords(store));
  const cache = stateCacheFor(store);
  await cache.records.sync(store);
  const version = cache.records.version();
  if (cache.state === null || cache.seed !== seed || cache.version !== version) {
    cache.state = assembleState(seed, {
      persons: cache.records.records<Person>("persons/"),
      documents: cache.records.records<Document>("documents/"),
      claims: cache.records.records<Claim>("claims/"),
      evidence: cache.records.records<EvidenceItem>("evidence/"),
      contributions: cache.records.records<StoredContribution>("contributions/"),
    });
    cache.seed = seed;
    cache.version = version;
  }
  return cache.state;
}

/**
 * A copy of the state whose record maps can be added to without touching the shared state: for a
 * request that writes records and wants to see them in its own state straight away.
 */
export function forkState(state: ApiState): ApiState {
  return {
    ...state,
    persons: new Map(state.persons),
    documents: new Map(state.documents),
    claims: new Map(state.claims),
    evidence: new Map(state.evidence),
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

/**
 * A judge is an account running a model. The account is given as its stable key (accountOf), so a
 * renamed login is the same judge; the publication rule compares model names trimmed and lower-cased.
 */
export function judgeKey(account: string, model: string): string {
  return JSON.stringify([account, model.trim().toLowerCase()]);
}

/**
 * The imported verdict that sits on a claim's panel under the given criteria, or null. An imported
 * not_yet_due is not on the panel: it records that the claim could not be judged when it was imported,
 * and the publication rule would hold the claim on it whatever later verdicts say, since an imported
 * verdict is never re-run.
 */
export function importedVerdictFor(state: ApiState, claimId: string, criteriaId: string): Verdict | null {
  const imported = state.imported.verdicts.get(claimId);
  return imported && imported.criteria_id === criteriaId && imported.grade !== "not_yet_due" ? imported : null;
}

/**
 * The verdicts on a claim under the given criteria, as the publication rule reads them: the imported
 * verdict first, when the claim has one under these criteria, then the accepted verdict contributions.
 * The imported verdict is Etak Labs' and joins the panel like any contributor's; its model is not recorded.
 *
 * Each judgement's `contributor` is the account's stable key (accountOf), not its name, so the
 * publication rule and its label count distinct accounts: verdicts one account gave under two logins
 * are one contributor's. Nothing here is shown; names come from the contributions themselves.
 */
export function judgementsFor(state: ApiState, claimId: string, criteriaId: string): PublicationJudgement[] {
  const judgements: PublicationJudgement[] = [];
  // One verdict per account and model: the earliest stored one counts. submitContribution refuses a
  // second, but a stored duplicate (two requests racing) must never stop the record from loading.
  const judges = new Set<string>();
  const imported = importedVerdictFor(state, claimId, criteriaId);
  if (imported) {
    judges.add(judgeKey(IMPORTED_ACCOUNT, IMPORTED_VERDICT_MODEL));
    judgements.push({ id: imported.id, contributor: IMPORTED_ACCOUNT, model: IMPORTED_VERDICT_MODEL, grade: imported.grade });
  }
  for (const stored of state.workByClaim.get(claimId) ?? []) {
    const contribution = stored.contribution;
    if (contribution.kind !== "verdict" || contribution.payload.criteria_id !== criteriaId) continue;
    const account = accountOf(stored);
    const judge = judgeKey(account, contribution.model);
    if (judges.has(judge)) continue;
    judges.add(judge);
    judgements.push({ id: contribution.id, contributor: account, model: contribution.model, grade: contribution.payload.grade });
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
 * The steps Etak Labs did on a claim through the import: the extraction of an imported claim, its
 * imported criteria and, when `verdictCriteriaId` names the criteria its imported verdict was given
 * under, that verdict. Research is not listed: Etak's evidence is not in opencred's pool, so the
 * record holds no research step from it, and no imported claim counts as one contributor's work
 * end to end.
 */
export function importedStepsFor(state: ApiState, claimId: string, verdictCriteriaId: string | null): ImportedClaimSteps[] {
  const steps: ClaimStep[] = [];
  if (state.imported.claimIds.has(claimId)) steps.push("extraction");
  if (state.imported.criteriaClaimIds.has(claimId)) steps.push("criteria");
  if (verdictCriteriaId !== null && importedVerdictFor(state, claimId, verdictCriteriaId)) steps.push("verdict");
  return steps.length > 0 ? [{ contributor: IMPORTED_CONTRIBUTOR, steps }] : [];
}

/**
 * Who did which steps on a claim: its document's extractors, its criteria writers, and the
 * researchers and judges under its current criteria's claim, with Etak Labs named for the steps that
 * were imported. Judges are named only once the claim has published, so the provenance never shows
 * who is on an open panel. An account is one contributor whatever login it used (contributionsByAccountName).
 */
export function provenanceFor(state: ApiState, claim: Claim, at: string): ClaimProvenance {
  const published = isPublished(state, claim.id, at);
  const contributions = contributionsByAccountName(state).filter((c) => published || c.kind !== "verdict");
  const current = published ? currentCriteria(state, claim.id, at) : null;
  return claimProvenance(claim, contributions, importedStepsFor(state, claim.id, current?.criteria.id ?? null));
}

