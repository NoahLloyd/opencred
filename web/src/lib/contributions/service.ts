import {
  documentExtractionProgress,
  extractClaimContext,
  verifiedExtractionQuotes,
  normalizeCandidateQuote,
  suggestSources,
  validateClaim,
  validateContribution,
  validateDocument,
  validateEvidenceItem,
  validatePerson,
  type Claim,
  type Contribution,
  type Document,
  type DocumentExtractionEntry,
  type EvidenceItem,
  type Person,
} from "@opencred/core";
import { ContributionVerifier, sha256Text, type ArchiveStore, type PageArchiver, type QuoteCheckTarget, type VerifierClock } from "@opencred/verifier";
import { resolveContributor, type ContributorIdentity } from "./auth";
import { checkContribution, StateVerifierRecords } from "./checks";
import type { SeedRecords } from "./seed";
import {
  claimIdFor,
  currentCriteria,
  evidenceIdFor,
  entersRecord,
  isPublished,
  loadState,
  pooledEvidence,
  publicationFor,
  researchFor,
  type ApiState,
  type StoredContribution,
} from "./state";
import type { RecordStore } from "./store";

/** Everything the contribution API needs from its environment, injected so tests run on the file system with a fake network. */
export interface ApiContext {
  store: RecordStore;
  archiveStore: ArchiveStore;
  archiver: PageArchiver;
  /** The seed records, loaded on first use. */
  seed(): Promise<SeedRecords>;
  /**
   * The current method version, computed from the method files when @opencred/core was built
   * (CURRENT_METHOD_VERSION). Contributions declaring any other version are refused.
   */
  methodVersion: string;
  /** Auditor accounts and their keys (see auditorKeysFromEnvironment). */
  auditorKeys: ReadonlyMap<string, string>;
  clock: VerifierClock;
  randomHex(bytes: number): string;
  /** A uniformly random integer in [0, n). */
  randomIndex(n: number): number;
  /** Keeps background work (Wayback snapshot requests) running after the response is sent. */
  waitUntil(promise: Promise<unknown>): void;
}

export interface ApiResult {
  status: number;
  body: unknown;
}

/** A judge's random assignment: the one claim they may judge next. */
export interface JudgingAssignment {
  id: string;
  contributor: string;
  claim_id: string;
  criteria_id: string;
  assigned_at: string;
  identity: ContributorIdentity;
}

/** Fields opencred sets itself; any value a contributor sends for them is discarded. */
const SERVER_FIELDS = ["id", "submitted_at", "check_results", "contributor_role"];
const DEFAULT_LIST_LIMIT = 20;
const MAX_LIST_LIMIT = 200;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function listLimit(value: unknown, fallback = DEFAULT_LIST_LIMIT): number {
  const n = typeof value === "number" ? value : typeof value === "string" && value !== "" ? Number(value) : fallback;
  return Number.isInteger(n) && n > 0 ? Math.min(n, MAX_LIST_LIMIT) : fallback;
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}

function newContributionId(context: ApiContext, now: Date): string {
  const stamp = now.toISOString().replace(/[-:.]/g, "");
  return "ct_" + stamp + "_" + context.randomHex(4);
}

/** Accepted extraction contributions as the completeness rule reads them, by document id, oldest first. */
function extractionEntriesByDocument(contributions: readonly StoredContribution[]): Map<string, DocumentExtractionEntry[]> {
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

/** Records a contribution points at that must exist before it can be checked; empty when all are present. */
function missingReferences(contribution: Contribution, state: ApiState): string[] {
  const missing: string[] = [];
  const needClaim = (id: string) => {
    if (!state.claims.has(id)) missing.push("claim " + id + " not found");
  };
  const needCriteria = (id: string, claimId: string) => {
    const criteria = state.criteria.get(id);
    if (!criteria) missing.push("criteria " + id + " not found");
    else if (criteria.claim_id !== claimId) missing.push("criteria " + id + " belong to claim " + criteria.claim_id + ", not " + claimId);
  };
  switch (contribution.kind) {
    case "source": {
      const { person_id: personId, person } = contribution.payload;
      if (person && person.id !== personId) missing.push("payload.person.id must equal payload.person_id");
      else if (person && state.persons.has(personId)) missing.push("person " + personId + " already exists; omit payload.person");
      else if (!person && !state.persons.has(personId)) missing.push("person " + personId + " not found; include payload.person to add them");
      break;
    }
    case "extraction": {
      const { person_id: personId, document_id: documentId, document_url: documentUrl } = contribution.payload;
      if (!state.persons.has(personId)) missing.push("person " + personId + " not found");
      if (!state.documents.has(documentId)) {
        const sameUrl = documentUrl ? [...state.documents.values()].find((d) => d.url === documentUrl) : undefined;
        if (!documentUrl) missing.push("document " + documentId + " not found; include document_url to add it");
        else if (sameUrl) missing.push("document_url is already document " + sameUrl.id + "; use that document_id");
      }
      break;
    }
    case "criteria": {
      needClaim(contribution.payload.claim_id);
      const supersedes = contribution.payload.supersedes_criteria_id;
      if (supersedes && !state.criteria.has(supersedes)) missing.push("criteria " + supersedes + " not found");
      break;
    }
    case "criteria_review":
    case "research":
    case "verdict":
      needClaim(contribution.payload.claim_id);
      needCriteria(contribution.payload.criteria_id, contribution.payload.claim_id);
      break;
  }
  return missing;
}

async function readAll<T>(store: RecordStore, prefix: string): Promise<T[]> {
  const keys = (await store.list(prefix)).filter((key) => key.endsWith(".json"));
  const bodies = await Promise.all(keys.map((key) => store.read(key)));
  return bodies.filter((body): body is string => body !== null).map((body) => JSON.parse(body) as T);
}

function assignmentsOf(context: ApiContext, contributor: string): Promise<JudgingAssignment[]> {
  return readAll<JudgingAssignment>(context.store, "assignments/" + contributor + "/");
}

function assertValid<T>(result: { valid: true; data: T } | { valid: false; errors: { path: string; message: string }[] }, what: string): T {
  if (!result.valid) throw new Error(what + " is not schema-valid: " + result.errors.map((e) => e.path + " " + e.message).join("; "));
  return result.data;
}

async function archivedAt(context: ApiContext, target: QuoteCheckTarget, fallback: string): Promise<{ at: string; title: string | null }> {
  const record = target.archive_record_id ? await context.archiveStore.getRecord(target.archive_record_id) : null;
  return { at: record?.fetched_at ?? fallback, title: record?.title ?? null };
}

/** A document with opencred's archive of its text recorded, if it was still pending. */
async function withArchive(context: ApiContext, document: Document, target: QuoteCheckTarget | undefined, fallback: string): Promise<Document> {
  if (document.archive_status !== "pending" || !target?.text_sha256) return document;
  const { at } = await archivedAt(context, target, fallback);
  return { ...document, text_sha256: target.text_sha256, archive_status: "archived", archived_at: at, archive_url: null };
}

function withPerson(document: Document, personId: string): Document {
  const personIds = document.person_ids ?? [];
  return personIds.includes(personId) ? document : { ...document, person_ids: [...personIds, personId] };
}

function documentIdForUrl(url: string): string {
  return "d_" + sha256Text(url).slice(0, 12);
}

/**
 * Writes the records an accepted contribution adds: new people, new or newly archived documents, claims
 * whose quotes verified (with context cut from opencred's archived text), and verified evidence items.
 * Criteria, reviews and verdicts are read straight from the contributions.
 */
async function materialize(context: ApiContext, state: ApiState, stored: StoredContribution) {
  const { contribution, quote_targets: targets } = stored;
  const checks = contribution.check_results.quote_checks ?? [];
  const written = { persons: [] as string[], documents: [] as string[], claims: [] as string[], evidence: [] as string[] };
  const at = contribution.submitted_at;
  const saveDocument = async (before: Document | undefined, after: Document) => {
    if (before && JSON.stringify(before) === JSON.stringify(after)) return;
    await context.store.write("documents/" + after.id + ".json", json(assertValid(validateDocument(after), "document " + after.id)));
    state.documents.set(after.id, after);
    written.documents.push(after.id);
  };

  if (contribution.kind === "source") {
    const { person, person_id: personId } = contribution.payload;
    if (person && !state.persons.has(personId)) {
      const record: Person = assertValid(validatePerson({ ...person, added_by: contribution.contributor, created_at: at }), "person " + personId);
      await context.store.create("persons/" + personId + ".json", json(record));
      state.persons.set(personId, record);
      written.persons.push(personId);
    }
    for (const [index, source] of contribution.payload.sources.entries()) {
      const target = targets[index];
      if (!checks[index]?.verified || !target?.text_sha256) continue;
      const existing = [...state.documents.values()].find((d) => d.url === source.url);
      if (existing) {
        await saveDocument(existing, withPerson(await withArchive(context, existing, target, at), personId));
        continue;
      }
      const { at: fetchedAt, title } = await archivedAt(context, target, at);
      const document: Document = {
        id: documentIdForUrl(source.url),
        url: source.url,
        title: source.title ?? title ?? source.url,
        published_at: source.published_at ?? null,
        text_sha256: target.text_sha256,
        archive_url: null,
        archive_status: "archived",
        added_by: contribution.contributor,
        person_ids: [personId],
        archived_at: fetchedAt,
        extraction_complete: false,
        ...(source.source_kind ? { source_kind: source.source_kind } : {}),
        ...(source.forward_looking !== undefined ? { forward_looking: source.forward_looking } : {}),
      };
      await saveDocument(undefined, document);
    }
  }

  if (contribution.kind === "extraction") {
    const { document_id: documentId, document_url: documentUrl, person_id: personId } = contribution.payload;
    const target = targets.find((t) => t.text_sha256 !== null);
    const existing = state.documents.get(documentId);
    let document: Document;
    if (existing) {
      document = withPerson(await withArchive(context, existing, target, at), personId);
    } else {
      if (!target?.text_sha256 || !documentUrl) return written;
      const { at: fetchedAt, title } = await archivedAt(context, target, at);
      document = {
        id: documentId,
        url: documentUrl,
        title: title ?? documentUrl,
        published_at: null,
        text_sha256: target.text_sha256,
        archive_url: null,
        archive_status: "archived",
        added_by: contribution.contributor,
        person_ids: [personId],
        archived_at: fetchedAt,
        extraction_complete: false,
      };
    }

    const pageText = target?.text_sha256 ? await context.archiveStore.getText(target.text_sha256) : null;
    const known = new Set(
      [...state.claims.values()].filter((claim) => claim.document_id === documentId).map((claim) => normalizeCandidateQuote(claim.quote)),
    );
    for (const [index, input] of contribution.payload.claims.entries()) {
      const check = checks[index];
      const key = normalizeCandidateQuote(input.quote);
      if (!check?.verified || known.has(key)) continue;
      known.add(key);
      const claim: Claim = assertValid(
        validateClaim({
          id: claimIdFor(contribution.id, index),
          person_id: personId,
          document_id: documentId,
          quote: input.quote,
          context: (pageText && extractClaimContext(pageText, input.quote)) ?? "",
          quote_check: check,
          said_on: input.said_on,
          claim_type: input.claim_type,
          proposition: input.proposition,
          due_date: input.due_date,
          stated_probability: input.stated_probability,
          hedging: input.hedging,
          topic: input.topic,
          intake_kind: contribution.payload.intake_kind,
          ...(input.not_checkable_reason !== undefined ? { not_checkable_reason: input.not_checkable_reason } : {}),
          extracted_at: at,
        }),
        "claim",
      );
      await context.store.create("claims/" + claim.id + ".json", json(claim));
      state.claims.set(claim.id, claim);
      written.claims.push(claim.id);
    }

    const extractions = extractionEntriesByDocument([...state.contributions, stored]).get(documentId) ?? [];
    const progress = documentExtractionProgress(document, extractions);
    await saveDocument(existing, { ...document, extraction_complete: progress.complete });
  }

  if (contribution.kind === "research") {
    for (const [index, input] of contribution.payload.evidence.entries()) {
      const check = checks[index];
      if (!check?.verified) continue;
      const item: EvidenceItem = assertValid(
        validateEvidenceItem({
          id: evidenceIdFor(contribution.id, index),
          claim_id: contribution.payload.claim_id,
          url: input.url,
          ...(input.title !== undefined ? { title: input.title } : {}),
          publisher: input.publisher,
          published_at: input.published_at,
          quote: input.quote,
          note: input.note,
          independence: input.independence,
          quote_check: check,
          ...(contribution.check_results.figure_checks?.[index] ? { figure_check: contribution.check_results.figure_checks[index] } : {}),
          archive_url: null,
          text_sha256: targets[index]?.text_sha256 ?? null,
          submitted_at: at,
        }),
        "evidence item",
      );
      await context.store.create("evidence/" + item.id + ".json", json(item));
      state.evidence.set(item.id, item);
      written.evidence.push(item.id);
    }
  }
  return written;
}

/**
 * POST /api/contributions. Accepts any contribution kind without id, submitted_at or check_results
 * (opencred sets them; values sent are discarded). Returns 400 for malformed or schema-invalid input,
 * 422 when it points at records that do not exist, and 201 with the stored record otherwise: a
 * contribution that fails its checks is still stored, publicly, with check_results explaining why.
 */
export async function submitContribution(context: ApiContext, request: Request, body: unknown): Promise<ApiResult> {
  if (!isPlainObject(body)) return { status: 400, body: { error: "Body must be a JSON object" } };
  const contributor = resolveContributor(request, body.contributor, context.auditorKeys);
  if (!contributor.ok) return { status: contributor.status, body: { error: contributor.error } };

  const now = context.clock.now();
  const fields = Object.fromEntries(Object.entries(body).filter(([key]) => !SERVER_FIELDS.includes(key)));
  const candidate: Record<string, unknown> = {
    ...fields,
    contributor: contributor.contributor,
    contributor_role: contributor.role,
    id: newContributionId(context, now),
    submitted_at: now.toISOString(),
    check_results: { status: "skipped" },
  };
  const validation = validateContribution(candidate);
  if (!validation.valid) {
    return { status: 400, body: { error: "Contribution does not match the Contribution schema", errors: validation.errors } };
  }

  if (validation.data.method_version !== context.methodVersion) {
    return {
      status: 409,
      body: {
        error:
          "method_version " + validation.data.method_version + " is not opencred's current method version " + context.methodVersion +
          ". Update your checkout of the opencred repository (agent/prompts and packages/core), rerun the work with the current method, and submit again.",
        method_version: context.methodVersion,
      },
    };
  }

  const state = await loadState(context.store, await context.seed());
  const missing = missingReferences(validation.data, state);
  if (missing.length > 0) return { status: 422, body: { error: "Contribution refers to records that do not exist", errors: missing } };

  const assignments = validation.data.kind === "verdict" ? await assignmentsOf(context, contributor.contributor) : [];
  const verifier = new ContributionVerifier({
    archiver: context.archiver,
    store: context.archiveStore,
    records: new StateVerifierRecords(state),
    clock: context.clock,
  });
  const verification = await checkContribution(candidate, {
    verifier,
    state,
    assignedClaimIds: new Set(assignments.map((a) => a.claim_id)),
  });
  context.waitUntil(Promise.all(verification.archives.map((page) => page.snapshot)));
  if (!verification.contribution) {
    return { status: 400, body: { error: "Contribution does not match the Contribution schema", errors: verification.check_results.errors } };
  }

  const stored: StoredContribution = {
    contribution: verification.contribution,
    identity: contributor.identity,
    quote_targets: verification.quote_targets,
  };
  await context.store.create("contributions/" + stored.contribution.id + ".json", json(stored));
  const records = entersRecord(stored)
    ? await materialize(context, state, stored)
    : { persons: [], documents: [], claims: [], evidence: [] };
  return { status: 201, body: { ...stored, records } };
}

/** A contribution as the public sees it: everything, except a verdict on a claim that has not published. */
function publicView(stored: StoredContribution, state: ApiState, at: string) {
  const { contribution } = stored;
  if (contribution.kind !== "verdict" || isPublished(state, contribution.payload.claim_id, at)) return stored;
  return {
    contribution: {
      id: contribution.id,
      kind: contribution.kind,
      contributor: contribution.contributor,
      model: contribution.model,
      harness: contribution.harness,
      method_version: contribution.method_version,
      submitted_at: contribution.submitted_at,
      check_results: { status: contribution.check_results.status },
      payload: { claim_id: contribution.payload.claim_id, criteria_id: contribution.payload.criteria_id },
    },
    identity: stored.identity,
    hidden: "Verdicts stay hidden until the claim publishes, so judges stay blind to each other.",
  };
}

function payloadField(contribution: Contribution, field: "claim_id" | "document_id" | "person_id"): string | undefined {
  const value = (contribution.payload as unknown as Record<string, unknown>)[field];
  return typeof value === "string" ? value : undefined;
}

/** GET /api/contributions: every contribution, newest first, filterable by kind, contributor, claim, document or person. */
export async function listContributions(context: ApiContext, query: URLSearchParams): Promise<ApiResult> {
  const state = await loadState(context.store, await context.seed());
  const at = context.clock.now().toISOString();
  const filters = {
    kind: query.get("kind"),
    contributor: query.get("contributor"),
    claim_id: query.get("claim_id"),
    document_id: query.get("document_id"),
    person_id: query.get("person_id"),
  };
  const matching = state.contributions
    .filter(({ contribution: c }) => {
      if (filters.kind && c.kind !== filters.kind) return false;
      if (filters.contributor && c.contributor !== filters.contributor) return false;
      if (filters.claim_id && payloadField(c, "claim_id") !== filters.claim_id) return false;
      if (filters.document_id && payloadField(c, "document_id") !== filters.document_id) return false;
      if (filters.person_id && payloadField(c, "person_id") !== filters.person_id) return false;
      return true;
    })
    .reverse();
  const limit = listLimit(query.get("limit"), 100);
  const offset = Math.max(0, Number(query.get("offset")) || 0);
  return {
    status: 200,
    body: {
      total: matching.length,
      offset,
      contributions: matching.slice(offset, offset + limit).map((stored) => publicView(stored, state, at)),
    },
  };
}

/** GET /api/claims/[id]/evidence: the pooled verified evidence every judge of the claim sees. */
export async function getClaimEvidence(context: ApiContext, claimId: string): Promise<ApiResult> {
  const state = await loadState(context.store, await context.seed());
  const claim = state.claims.get(claimId);
  if (!claim) return { status: 404, body: { error: "Claim not found", claim_id: claimId } };
  const at = context.clock.now().toISOString();
  const current = currentCriteria(state, claimId, at);
  const pool = pooledEvidence(state, claimId, at);
  let dropped = 0;
  if (current) {
    for (const stored of researchFor(state, claimId, current.criteria.id)) {
      dropped += (stored.contribution.check_results.quote_checks ?? []).filter((check) => !check.verified).length;
    }
  }
  const publication = publicationFor(state, claimId, at);
  return {
    status: 200,
    body: {
      claim: {
        id: claim.id,
        person_id: claim.person_id,
        document_id: claim.document_id,
        quote: claim.quote,
        proposition: claim.proposition,
        claim_type: claim.claim_type,
        said_on: claim.said_on,
        due_date: claim.due_date,
      },
      criteria: current ? { ...current.criteria, accepted: current.accepted } : null,
      publication:
        publication?.status === "published"
          ? { status: "published", grade: publication.grade, shown_alongside: publication.shown_alongside, insufficient_evidence_note: publication.insufficient_evidence_note }
          : { status: "unpublished" },
      evidence: pool.map((item) => (item.figure_check?.note_hidden ? { ...item, note: null, note_hidden: true } : item)),
      counts: { pooled: pool.length, dropped_unverified: dropped, notes_hidden: pool.filter((item) => item.figure_check?.note_hidden).length },
    },
  };
}

function judgeable(state: ApiState, at: string, contributor: string | null): { claim_id: string; criteria_id: string }[] {
  const today = at.slice(0, 10);
  const own = contributor ? state.contributions.map((s) => s.contribution).filter((c) => c.contributor === contributor) : [];
  const result: { claim_id: string; criteria_id: string }[] = [];
  for (const claim of state.claims.values()) {
    const current = currentCriteria(state, claim.id, at);
    if (!current?.accepted || current.criteria.judge_at > today) continue;
    if (pooledEvidence(state, claim.id, at).length === 0 || isPublished(state, claim.id, at)) continue;
    const conflicted = own.some(
      (c) =>
        (c.kind === "extraction" && c.payload.document_id === claim.document_id) ||
        (c.kind === "research" && c.payload.claim_id === claim.id) ||
        (c.kind === "verdict" && c.payload.claim_id === claim.id && c.payload.criteria_id === current.criteria.id),
    );
    if (!conflicted) result.push({ claim_id: claim.id, criteria_id: current.criteria.id });
  }
  return result.sort((a, b) => compareStrings(a.claim_id, b.claim_id));
}

/**
 * A contributor's judging assignment: their open one if they have one, otherwise a claim drawn at
 * random from those they may judge. Judges never pick claims, so they cannot target a verdict.
 */
async function assignmentFor(context: ApiContext, state: ApiState, contributor: string, identity: ContributorIdentity, at: string) {
  const open = judgeable(state, at, contributor);
  const openKeys = new Set(open.map((o) => o.claim_id + " " + o.criteria_id));
  const existing = (await assignmentsOf(context, contributor))
    .filter((a) => openKeys.has(a.claim_id + " " + a.criteria_id))
    .sort((a, b) => compareStrings(b.assigned_at, a.assigned_at))[0];
  if (existing) return existing;
  if (open.length === 0) return null;
  const pick = open[context.randomIndex(open.length)]!;
  const assignment: JudgingAssignment = {
    id: "as_" + at.replace(/[-:.]/g, "") + "_" + context.randomHex(4),
    contributor,
    claim_id: pick.claim_id,
    criteria_id: pick.criteria_id,
    assigned_at: at,
    identity,
  };
  await context.store.create("assignments/" + contributor + "/" + assignment.id + ".json", json(assignment));
  return assignment;
}

/**
 * GET /api/work: open work, most needed first. Free choice for steps that add material (sources,
 * extractions, criteria, reviews, research); judging only through a random assignment, issued when
 * the request names a contributor.
 */
export async function listOpenWork(context: ApiContext, request: Request, options: { contributor?: string | null; limit?: unknown }): Promise<ApiResult> {
  let judge: { contributor: string; identity: ContributorIdentity } | null = null;
  if (options.contributor) {
    const resolved = resolveContributor(request, options.contributor, context.auditorKeys);
    if (!resolved.ok) return { status: resolved.status, body: { error: resolved.error } };
    if (resolved.role === "contributor") judge = resolved;
  }
  const limit = listLimit(options.limit);
  const state = await loadState(context.store, await context.seed());
  const now = context.clock.now();
  const at = now.toISOString();
  const section = <T>(items: T[]) => ({ total: items.length, items: items.slice(0, limit) });

  const documents = [...state.documents.values()];
  const people = [...state.persons.values()]
    .map((person) => {
      const own = documents.filter((d) => d.person_ids?.includes(person.id));
      return {
        person_id: person.id,
        slug: person.slug,
        name: person.name,
        documents: own.length,
        suggested_sources: suggestSources(own, { reference_year: now.getUTCFullYear() }).slice(0, 3),
      };
    })
    .filter((p) => p.suggested_sources.length > 0)
    .sort((a, b) => a.documents - b.documents || compareStrings(a.person_id, b.person_id));

  const extractionsByDocument = extractionEntriesByDocument(state.contributions);
  const extraction = documents
    .map((d) => ({ document: d, progress: documentExtractionProgress(d, extractionsByDocument.get(d.id) ?? []) }))
    .filter(({ progress }) => !progress.complete)
    .sort(
      (a, b) =>
        Number(b.progress.single_claim_submitted) - Number(a.progress.single_claim_submitted) ||
        a.progress.extractions_needed - b.progress.extractions_needed ||
        compareStrings(a.document.id, b.document.id),
    )
    .map(({ document: d, progress }) => ({
      document_id: d.id,
      url: d.url,
      title: d.title,
      person_ids: d.person_ids ?? [],
      archive_status: d.archive_status ?? "archived",
      full_extractors: progress.full_extractors,
      extractions_needed: progress.extractions_needed,
      extractions_disagree: progress.extractions_disagree,
      single_claim_submitted: progress.single_claim_submitted,
    }));

  const needsCriteria: { claim_id: string; person_id: string; proposition: string }[] = [];
  const needsReview: { claim_id: string; criteria_id: string; submitted_at: string; reviews: Record<string, number> }[] = [];
  const needsResearch: { claim_id: string; criteria_id: string; evidence_items: number }[] = [];
  for (const claim of state.claims.values()) {
    if (claim.claim_type === "not_checkable") continue;
    const current = currentCriteria(state, claim.id, at);
    if (!current) {
      needsCriteria.push({ claim_id: claim.id, person_id: claim.person_id, proposition: claim.proposition });
    } else if (!current.accepted) {
      const reviews = { accept: 0, revise: 0, reject: 0 };
      for (const review of current.criteria.reviews) reviews[review.decision]++;
      needsReview.push({ claim_id: claim.id, criteria_id: current.criteria.id, submitted_at: current.criteria.submitted_at, reviews });
    } else if (!isPublished(state, claim.id, at)) {
      needsResearch.push({ claim_id: claim.id, criteria_id: current.criteria.id, evidence_items: pooledEvidence(state, claim.id, at).length });
    }
  }
  needsReview.sort((a, b) => compareStrings(a.submitted_at, b.submitted_at) || compareStrings(a.claim_id, b.claim_id));
  needsResearch.sort((a, b) => a.evidence_items - b.evidence_items || compareStrings(a.claim_id, b.claim_id));

  const assignment = judge ? await assignmentFor(context, state, judge.contributor, judge.identity, at) : null;
  return {
    status: 200,
    body: {
      generated_at: at,
      method_version: context.methodVersion,
      people_with_coverage_gaps: section(people),
      documents_needing_extraction: section(extraction),
      claims_needing_criteria: section(needsCriteria),
      criteria_needing_review: section(needsReview),
      claims_needing_research: section(needsResearch),
      judging: {
        claims_awaiting_judges: judgeable(state, at, null).length,
        assignment,
        how: judge
          ? "Judge only the assigned claim: read GET /api/claims/{claim_id}/evidence, then submit a verdict contribution."
          : "Judging is by random assignment: call GET /api/work?contributor=<your handle> to receive one.",
      },
    },
  };
}

/**
 * The cron job: archive documents still pending (imported records and others opencred has not
 * fetched), up to limit per run, and copy finished Wayback snapshots onto archived documents.
 */
export async function processPendingWork(context: ApiContext, limit = 10): Promise<ApiResult> {
  const state = await loadState(context.store, await context.seed());
  const documents = [...state.documents.values()].sort((a, b) => compareStrings(a.id, b.id));
  const pending = documents.filter((d) => d.archive_status === "pending");
  const archived: string[] = [];
  const failed: { document_id: string; error: string }[] = [];
  const snapshots: Promise<unknown>[] = [];
  for (const document of pending.slice(0, limit)) {
    try {
      const page = await context.archiver.archive(document.url);
      snapshots.push(page.snapshot);
      const updated: Document = {
        ...document,
        text_sha256: page.record.text_sha256,
        archive_status: "archived",
        archived_at: page.record.fetched_at,
        archive_url: page.record.snapshot.status === "saved" ? page.record.snapshot.archive_url : null,
      };
      await context.store.write("documents/" + document.id + ".json", json(assertValid(validateDocument(updated), "document " + document.id)));
      archived.push(document.id);
    } catch (error) {
      failed.push({ document_id: document.id, error: (error as Error).message });
    }
  }
  context.waitUntil(Promise.all(snapshots));

  const linked: string[] = [];
  for (const document of documents) {
    if (document.archive_status === "pending" || document.archive_url !== null || !document.text_sha256) continue;
    const record = await context.archiveStore.latestRecordForUrl(document.url);
    if (record?.snapshot.status !== "saved") continue;
    const updated = { ...document, archive_url: record.snapshot.archive_url };
    await context.store.write("documents/" + document.id + ".json", json(assertValid(validateDocument(updated), "document " + document.id)));
    linked.push(document.id);
  }
  return {
    status: 200,
    body: { pending_documents: pending.length, archived, failed, remaining: pending.length - archived.length, snapshot_links_added: linked },
  };
}
