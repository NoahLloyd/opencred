import {
  CRITERIA_REVIEWER_SLOTS,
  documentExtractionProgress,
  extractClaimContext,
  verifiedExtractionQuotes,
  normalizeCandidateQuote,
  publicationLabel,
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
import { accountKeyOf, bearerToken, resolveContributor, type ContributorIdentity } from "./auth";
import type { GitHubSignIn } from "./github-sign-in";
import { checkContribution, StateVerifierRecords, workedOnClaim } from "./checks";
import { hourlyLimitFor, loadDisputes, maintainerOf, maintainerView, openSpotCheckTasks, submissionsInLastHour } from "./oversight";
import type { SeedRecords } from "./seed";
import { CANONICAL_URL } from "../site";
import { cleanSubjectParam, isReservedSlug, resolveSubjectParam } from "../subjects";
import {
  accountOf,
  awaitingReviewers,
  claimIdFor,
  currentCriteria,
  evidenceIdFor,
  entersRecord,
  isCriteriaTurnedBack,
  isPublished,
  openReviewerSlots,
  judgeKey,
  judgementsFor,
  loadState,
  provenanceFor,
  pooledEvidence,
  publicationFor,
  researchFor,
  type ApiState,
  type StoredContribution,
} from "./state";
import { RecordExistsError, type RecordStore } from "./store";
import { reserveHourlySubmission } from "./rate-limit";
import { readJsonRecords } from "./records";
import { criteriaIdFor, forkState } from "./state";

/** Everything the contribution API needs from its environment, injected so tests run on the file system with a fake network. */
export interface ApiContext {
  store: RecordStore;
  archiveStore: ArchiveStore;
  archiver: PageArchiver;
  /**
   * The same archiver without Wayback snapshot requests, for bulk archiving by the cron job, which then
   * requests snapshots through archiver within its per-run allowance. When absent the cron job archives
   * with archiver, so every page gets a request as it is archived.
   */
  bulkArchiver?: PageArchiver;
  /** The seed records, loaded on first use. */
  seed(): Promise<SeedRecords>;
  /**
   * The current method version, computed from the method files when @opencred/core was built
   * (CURRENT_METHOD_VERSION). Contributions declaring any other version are refused.
   */
  methodVersion: string;
  /** Auditor accounts and their keys (see auditorKeysFromEnvironment). */
  auditorKeys: ReadonlyMap<string, string>;
  /** Maintainer keys for the internal flags endpoint (see maintainerKeysFromEnvironment). Absent means nobody can read it. */
  maintainerKeys?: ReadonlyMap<string, string>;
  /** Most contributions one account may submit in a rolling hour. Defaults to DEFAULT_RATE_LIMIT_PER_HOUR. */
  rateLimitPerHour?: number;
  /** GitHub logins, in lower case, whose accounts have no hourly limit (see trustedContributorsFromEnvironment). */
  trustedContributors?: ReadonlySet<string>;
  /** The GitHub App contributors sign in through, or null when it is not configured. */
  github: GitHubSignIn | null;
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

/**
 * What a client does when its contribution was made under a method version the site no longer
 * accepts (409), for each kind of client. The prompts and schemas the site accepts are the ones it
 * serves itself, so neither needs a checkout of the repository.
 */
export const STALE_METHOD_ADVICE =
  "With the opencred CLI: run it again; it fetches the current prompts and schemas from /api/method itself and works under them. " +
  "Any other agent: read /run.txt again and the prompts it links to (/api/method/prompts/<step>.md, or /api/method for all of them), " +
  "redo the step under the current prompt, and submit it with the method_version this answer states.";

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

/**
 * A copy in uniformly random order (Fisher-Yates over randomIndex). Sorting the copy by priority,
 * which is stable, then leaves items of equal priority in random order, so two contributors asking
 * at the same moment are not handed the same items.
 */
function shuffled<T>(items: readonly T[], randomIndex: (n: number) => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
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

/**
 * A document's extractions: Etak Labs' imported one first, when the document came with imported
 * claims, then the contributed ones. An imported document is therefore already extracted in full.
 */
function extractionsOf(state: ApiState, contributed: ReadonlyMap<string, DocumentExtractionEntry[]>, documentId: string): DocumentExtractionEntry[] {
  const imported = state.imported.extractions.get(documentId);
  const own = contributed.get(documentId) ?? [];
  return imported ? [imported, ...own] : own;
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

/**
 * Why a source contribution's new person cannot have the slug it asks for; empty when it can. The
 * slug is the person's address on the site, so it must not be one of the site's own routes
 * (isReservedSlug) and must not already lead to someone: an existing person's slug, one of their
 * public handles, which the site answers as aliases of their page, or one of their recorded aliases.
 */
function personAddressErrors(contribution: Contribution, state: ApiState): string[] {
  if (contribution.kind !== "source" || !contribution.payload.person || state.persons.has(contribution.payload.person_id)) return [];
  const slug = contribution.payload.person.slug;
  const wanted = cleanSubjectParam(slug);
  if (isReservedSlug(slug)) return ["payload.person.slug " + JSON.stringify(slug) + " is an address of the site itself and cannot be a person's; choose another slug"];
  const taken = (personId: string, what: string) => ["payload.person.slug " + JSON.stringify(slug) + " is already " + what + " of person " + personId + "; add sources to that person, or choose another slug"];
  for (const person of state.persons.values()) {
    if (cleanSubjectParam(person.slug) === wanted) return taken(person.id, "the slug");
    const links = person.public_links ?? {};
    const handles = [links.x_handle, links.linkedin_slug, links.bluesky_handle, ...(person.aliases ?? [])];
    if (handles.some((handle) => typeof handle === "string" && cleanSubjectParam(handle) === wanted)) return taken(person.id, "a handle or alias");
  }
  // The static import the site's pages are built from answers its own slugs and handles first.
  const shown = resolveSubjectParam(slug);
  return shown ? taken(shown.subject.id, "an address") : [];
}

/** Every readable record under a prefix; one that does not parse is skipped and reported, not fatal (readJsonRecords). */
function readAll<T>(store: RecordStore, prefix: string): Promise<T[]> {
  return readJsonRecords<T>(store, prefix);
}

/**
 * An account's judging assignments. They are stored under the account's stable key, so they follow
 * the account through a change of login and a renamed account cannot draw again. Assignments stored
 * before that are under the login they were issued to: those are read too, and kept only when their
 * recorded identity is this account's, so a login someone else held earlier brings nothing with it.
 */
async function assignmentsOf(context: ApiContext, contributor: string, account: string): Promise<JudgingAssignment[]> {
  const prefixes = [...new Set(["assignments/" + account + "/", "assignments/" + contributor + "/"])];
  const found = (await Promise.all(prefixes.map((prefix) => readAll<JudgingAssignment>(context.store, prefix)))).flat();
  return found.filter((assignment) => accountKeyOf(assignment.contributor, assignment.identity) === account);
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
  const written = { persons: [] as string[], documents: [] as string[], claims: [] as string[], criteria: [] as string[], evidence: [] as string[] };
  if (contribution.kind === "criteria") written.criteria.push(criteriaIdFor(contribution.id));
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

    const extractions = extractionsOf(state, extractionEntriesByDocument([...state.contributions, stored]), documentId);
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
  const contributor = await resolveContributor(request, body.contributor, context);
  if (!contributor.ok) return { status: contributor.status, body: { error: contributor.error } };
  if (typeof body.kind === "string" && !contributor.permissions.kinds.includes(body.kind)) {
    return { status: 403, body: { error: "This account's tier may not submit " + body.kind + " contributions" } };
  }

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
          ", so nothing was stored. " + STALE_METHOD_ADVICE,
        method_version: context.methodVersion,
      },
    };
  }

  // The loaded state is shared between requests; this request adds the records it writes to its own copy.
  const state = forkState(await loadState(context.store, await context.seed()));
  // Abuse detection is mechanical and separate from the checks: a plain rate limit per account.
  const rateLimit = hourlyLimitFor({ role: contributor.role, login: contributor.contributor }, context);
  const overRateLimit: ApiResult = { status: 429, body: { error: "This account has submitted " + rateLimit + " contributions in the last hour, the most allowed. Try again later." } };
  const account = accountKeyOf(contributor.contributor, contributor.identity);
  if (rateLimit !== null && submissionsInLastHour(state, account, now) >= rateLimit) return overRateLimit;
  const missing = missingReferences(validation.data, state);
  if (missing.length > 0) return { status: 422, body: { error: "Contribution refers to records that do not exist", errors: missing } };
  const address = personAddressErrors(validation.data, state);
  if (address.length > 0) return { status: 422, body: { error: "The new person's slug is not available", errors: address } };

  const assignments = validation.data.kind === "verdict" ? await assignmentsOf(context, contributor.contributor, account) : [];
  const verifier = new ContributionVerifier({
    archiver: context.archiver,
    store: context.archiveStore,
    records: new StateVerifierRecords(state, { account, contributor: contributor.contributor }),
    clock: context.clock,
  });
  const verification = await checkContribution(candidate, {
    verifier,
    state,
    account,
    assignedClaimIds: new Set(assignments.map((a) => a.claim_id)),
  });
  context.waitUntil(Promise.all(verification.archives.map((page) => page.snapshot)));
  if (!verification.contribution) {
    return { status: 400, body: { error: "Contribution does not match the Contribution schema", errors: verification.check_results.errors } };
  }
  // The count above read state from before this request's checks, so requests arriving together all
  // pass it. The reservation is atomic: only as many as the limit allows are stored in any hour.
  if (rateLimit !== null && !(await reserveHourlySubmission(context.store, account, rateLimit, now, verification.contribution.id))) {
    return overRateLimit;
  }

  const stored: StoredContribution = {
    contribution: verification.contribution,
    identity: contributor.identity,
    quote_targets: verification.quote_targets,
  };
  const verdict = stored.contribution;
  if (verdict.kind === "verdict" && entersRecord(stored) && !(await reserveVerdictSlot(context.store, verdict, account, now))) {
    return {
      status: 409,
      body: {
        error:
          verdict.contributor + " already judged claim " + verdict.payload.claim_id + " under criteria " + verdict.payload.criteria_id +
          " with model " + verdict.model + "; nothing was stored",
      },
    };
  }
  await context.store.create("contributions/" + stored.contribution.id + ".json", json(stored));
  const records = entersRecord(stored)
    ? await materialize(context, state, stored)
    : { persons: [], documents: [], claims: [], criteria: [], evidence: [] };
  const c = stored.contribution;
  const claimId =
    c.kind === "extraction"
      ? records.claims[0] ?? null
      : c.kind === "source"
        ? null
        : c.payload.claim_id;
  const personId =
    c.kind === "source" || c.kind === "extraction"
      ? c.payload.person_id
      : claimId
        ? state.claims.get(claimId)?.person_id
        : undefined;
  const person = personId ? state.persons.get(personId) : undefined;
  const urls: { profile: string; claim?: string; person?: string } = {
    profile: `${CANONICAL_URL}/u/${encodeURIComponent(c.contributor)}`,
    ...(claimId ? { claim: `${CANONICAL_URL}/c/${encodeURIComponent(claimId)}` } : {}),
    ...(person ? { person: `${CANONICAL_URL}/${person.slug}` } : {}),
  };
  return { status: 201, body: { ...stored, records, urls } };
}

const STALE_VERDICT_SLOT_MS = 60_000;

/**
 * Reserves the one verdict an account's model may give on a claim under its criteria. The slot is
 * keyed by the account's stable key, so a renamed login meets the slot its earlier name took. The check in
 * apiRuleErrors reads state loaded before the write, so two requests arriving together both pass it;
 * creating this record is atomic, so only one of them is stored. A slot whose contribution was never
 * stored (the write after it failed) is released once it is a minute old.
 */
async function reserveVerdictSlot(
  store: RecordStore,
  verdict: { id: string; model: string; payload: { claim_id: string; criteria_id: string } },
  account: string,
  now: Date,
): Promise<boolean> {
  const key = "verdict-slots/" + sha256Text([verdict.payload.claim_id, verdict.payload.criteria_id, judgeKey(account, verdict.model)].join("\n")) + ".json";
  const body = json({ contribution_id: verdict.id, reserved_at: now.toISOString() });
  try {
    await store.create(key, body);
    return true;
  } catch (error) {
    if (!(error instanceof RecordExistsError)) throw error;
  }
  const holder = JSON.parse((await store.read(key)) ?? "{}") as { contribution_id?: string; reserved_at?: string };
  const age = now.getTime() - Date.parse(holder.reserved_at ?? "");
  const stale = !(age < STALE_VERDICT_SLOT_MS) && (!holder.contribution_id || (await store.read("contributions/" + holder.contribution_id + ".json")) === null);
  if (!stale) return false;
  await store.write(key, body);
  return true;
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
          ? {
              status: "published",
              grade: publication.grade,
              shown_alongside: publication.shown_alongside,
              insufficient_evidence_note: publication.insufficient_evidence_note,
              label: publication.label,
            }
          : { status: "unpublished" },
      provenance: provenanceFor(state, claim, at),
      evidence: pool.map((item) => (item.figure_check?.note_hidden ? { ...item, note: null, note_hidden: true } : item)),
      counts: { pooled: pool.length, dropped_unverified: dropped, notes_hidden: pool.filter((item) => item.figure_check?.note_hidden).length },
    },
  };
}

/** A claim that can take a verdict now, with how well checked it already is. */
interface JudgeableClaim {
  claim_id: string;
  criteria_id: string;
  verdicts: number;
  /** Distinct accounts behind those verdicts: what the queue orders by. */
  contributors: number;
  model_families: string[];
  published: boolean;
}

/** Model families as they count towards how well checked a claim is: at most one per account (publicationLabel's counted_model_families). */
function countedFamilies(claim: JudgeableClaim): number {
  return Math.min(claim.model_families.length, claim.contributors);
}

/**
 * Least checked first: disputed claims (an internal flag, never part of a response), then fewest
 * distinct accounts on the panel, then fewest counted model families. The number of verdicts is not
 * read: one account may give several, under model names it declares itself, and that must neither
 * count as further checks nor move a claim down the queue. Claims nobody has judged therefore come
 * before claims that hold only Etak Labs' imported verdict. Claims that compare equal are equally needed.
 */
function leastCheckedFirst(disputed: ReadonlySet<string>): (a: JudgeableClaim, b: JudgeableClaim) => number {
  return (a, b) => Number(disputed.has(b.claim_id)) - Number(disputed.has(a.claim_id)) || a.contributors - b.contributors || countedFamilies(a) - countedFamilies(b);
}

/**
 * Claims that can take a verdict: accepted criteria, due, and verified evidence in the pool. A
 * published claim stays on the list, since it publishes on its first verdict and gains judges after.
 * Least checked first (leastCheckedFirst), then by claim id. With an account (its stable key), the
 * claims that account has already judged under the current criteria are left out, whatever login it
 * judged them under.
 */
function judgeable(state: ApiState, at: string, account: string | null, disputed: ReadonlySet<string> = new Set()): JudgeableClaim[] {
  const today = at.slice(0, 10);
  const own = account ? state.contributions.filter((s) => entersRecord(s) && accountOf(s) === account).map((s) => s.contribution) : [];
  const result: JudgeableClaim[] = [];
  for (const claim of state.claims.values()) {
    const current = currentCriteria(state, claim.id, at);
    if (!current?.accepted || current.criteria.judge_at > today) continue;
    if (pooledEvidence(state, claim.id, at).length === 0) continue;
    const alreadyJudged = own.some((c) => c.kind === "verdict" && c.payload.claim_id === claim.id && c.payload.criteria_id === current.criteria.id);
    if (alreadyJudged) continue;
    const judgements = judgementsFor(state, claim.id, current.criteria.id);
    const label = publicationLabel(judgements);
    result.push({
      claim_id: claim.id,
      criteria_id: current.criteria.id,
      verdicts: label.verdicts,
      contributors: label.contributors,
      model_families: label.model_families,
      published: isPublished(state, claim.id, at),
    });
  }
  const priority = leastCheckedFirst(disputed);
  return result.sort((a, b) => priority(a, b) || compareStrings(a.claim_id, b.claim_id));
}

/**
 * A contributor's judging assignment: their open one if they have one, otherwise a claim drawn at
 * random from the least checked claims they may judge (fewest accounts on the panel, then fewest
 * counted model families). Assigned judges never pick claims, so they cannot target a verdict. The
 * assignment belongs to the account, not the login: it is stored and looked up under the account's
 * stable key, so changing login neither loses an open assignment nor draws a new one.
 */
async function assignmentFor(context: ApiContext, state: ApiState, contributor: string, identity: ContributorIdentity, at: string, disputed: ReadonlySet<string>) {
  const account = accountKeyOf(contributor, identity);
  const open = judgeable(state, at, account, disputed);
  const openKeys = new Set(open.map((o) => o.claim_id + " " + o.criteria_id));
  const existing = (await assignmentsOf(context, contributor, account))
    .filter((a) => openKeys.has(a.claim_id + " " + a.criteria_id))
    .sort((a, b) => compareStrings(b.assigned_at, a.assigned_at))[0];
  if (existing) return existing;
  if (open.length === 0) return null;
  const first = open[0]!;
  const priority = leastCheckedFirst(disputed);
  const least = open.filter((o) => priority(o, first) === 0);
  const pick = least[context.randomIndex(least.length)]!;
  const assignment: JudgingAssignment = {
    id: "as_" + at.replace(/[-:.]/g, "") + "_" + context.randomHex(4),
    contributor,
    claim_id: pick.claim_id,
    criteria_id: pick.criteria_id,
    assigned_at: at,
    identity,
  };
  await context.store.create("assignments/" + account + "/" + assignment.id + ".json", json(assignment));
  return assignment;
}

/**
 * GET /api/work: open work, most needed first. Work of equal priority is listed in a random order
 * on every request, so contributors asking at the same moment are not handed the same items. Free
 * choice for steps that add material (sources, extractions, criteria, reviews, research). Judging is
 * by random assignment from the least checked claims, issued when the request carries a
 * contributor's key; a contributor may also judge a claim their own accepted extraction produced, or
 * one whose evidence pool holds a verified item from their own accepted research (workedOnClaim),
 * which the response lists as own_claims.
 *
 * Etak Labs' imported work counts like any contributor's: an imported document is already extracted,
 * imported criteria are accepted, and an imported verdict is the first verdict on its claim. Such a
 * claim is published and stays open to research and to further verdicts.
 */
export async function listOpenWork(context: ApiContext, request: Request, options: { contributor?: string | null; limit?: unknown }): Promise<ApiResult> {
  let judge: { contributor: string; identity: ContributorIdentity } | null = null;
  if (options.contributor || bearerToken(request) !== null) {
    const resolved = await resolveContributor(request, options.contributor ?? undefined, context);
    if (!resolved.ok) return { status: resolved.status, body: { error: resolved.error } };
    if (resolved.permissions.judging) judge = resolved;
  }
  const limit = listLimit(options.limit);
  const state = await loadState(context.store, await context.seed());
  const now = context.clock.now();
  const at = now.toISOString();
  /** A list in priority order, items of equal priority in a random order for this request. */
  const section = <T>(items: readonly T[], priority: (a: T, b: T) => number) => ({
    total: items.length,
    items: shuffled(items, context.randomIndex).sort(priority).slice(0, limit),
  });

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
    .filter((p) => p.suggested_sources.length > 0);

  // An imported document that came with claims has Etak Labs' full extraction, so it is complete.
  const extractionsByDocument = extractionEntriesByDocument(state.contributions);
  const extraction = documents
    .map((d) => ({ document: d, progress: documentExtractionProgress(d, extractionsOf(state, extractionsByDocument, d.id)) }))
    .filter(({ progress }) => !progress.complete)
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

  type ReviewCounts = Record<"accept" | "revise" | "reject", number>;
  const needsCriteria: { claim_id: string; person_id: string; proposition: string; turned_back?: { criteria_id: string; reviews: ReviewCounts } }[] = [];
  const needsReview: { claim_id: string; criteria_id: string; submitted_at: string; reviews: ReviewCounts; awaiting_reviewers: string[]; open_reviewer_slots: string[] }[] = [];
  const needsResearch: { claim_id: string; criteria_id: string; evidence_items: number; verdicts: number }[] = [];
  for (const claim of state.claims.values()) {
    if (claim.claim_type === "not_checkable") continue;
    const current = currentCriteria(state, claim.id, at);
    if (!current) {
      needsCriteria.push({ claim_id: claim.id, person_id: claim.person_id, proposition: claim.proposition });
      continue;
    }
    if (current.accepted) {
      // Open to research until it has pooled evidence and a published verdict: a claim holding only an
      // imported verdict is published, and still has nothing in opencred's own pool.
      const pooled = pooledEvidence(state, claim.id, at).length;
      if (pooled === 0 || !isPublished(state, claim.id, at)) {
        needsResearch.push({ claim_id: claim.id, criteria_id: current.criteria.id, evidence_items: pooled, verdicts: judgementsFor(state, claim.id, current.criteria.id).length });
      }
      continue;
    }
    const reviews: ReviewCounts = { accept: 0, revise: 0, reject: 0 };
    for (const review of current.criteria.reviews) reviews[review.decision]++;
    if (isCriteriaTurnedBack(current.criteria, at)) {
      // A reviewer turned the criteria back: the claim needs a new version, which supersedes them.
      needsCriteria.push({ claim_id: claim.id, person_id: claim.person_id, proposition: claim.proposition, turned_back: { criteria_id: current.criteria.id, reviews } });
    } else {
      needsReview.push({
        claim_id: claim.id,
        criteria_id: current.criteria.id,
        submitted_at: current.criteria.submitted_at,
        reviews,
        awaiting_reviewers: awaitingReviewers(current.criteria, at),
        open_reviewer_slots: openReviewerSlots(current.criteria, at),
      });
    }
  }

  const disputed = new Set((await loadDisputes(context.store)).keys());
  const assignment = judge ? await assignmentFor(context, state, judge.contributor, judge.identity, at, disputed) : null;
  const needsVerdicts = judgeable(state, at, null, disputed);
  const judgeAccount = judge ? accountKeyOf(judge.contributor, judge.identity) : null;
  const ownContributions = judgeAccount ? state.contributions.filter((stored) => accountOf(stored) === judgeAccount) : [];
  const ownClaims = judgeAccount ? judgeable(state, at, judgeAccount).filter((o) => workedOnClaim(state, ownContributions, o.claim_id, at)) : [];
  return {
    status: 200,
    body: {
      generated_at: at,
      method_version: context.methodVersion,
      ordering:
        "Each list is most needed first, and a claim nobody has judged comes before one that already holds a verdict. Claims needing verdicts are ordered by how many different accounts have judged them, not by how many verdicts they hold. Items of equal priority are in a random order on every request, so take from the top.",
      people_with_coverage_gaps: section(people, (a, b) => a.documents - b.documents),
      documents_needing_extraction: section(
        extraction,
        (a, b) => Number(b.single_claim_submitted) - Number(a.single_claim_submitted) || a.extractions_needed - b.extractions_needed,
      ),
      // Claims whose criteria were turned back first: they already have a review to work from.
      claims_needing_criteria: section(needsCriteria, (a, b) => Number(b.turned_back !== undefined) - Number(a.turned_back !== undefined)),
      // Oldest day first.
      criteria_needing_review: section(needsReview, (a, b) => compareStrings(a.submitted_at.slice(0, 10), b.submitted_at.slice(0, 10))),
      criteria_review: {
        how:
          "Criteria need one review from an account other than their author's. The first accept opens the claim to research and stands whatever is reviewed later. " +
          "A revise or reject sends the claim back to claims_needing_criteria with turned_back set: write a new version with supersedes_criteria_id set to turned_back.criteria_id " +
          "(GET /api/claims/{claim_id} shows the review notes). Reviewer slots are optional: awaiting_reviewers lists the required slots still to review, which is none today, " +
          "and open_reviewer_slots the slots that have not reviewed yet, for the slot's own account.",
      },
      criteria_reviewer_slots: CRITERIA_REVIEWER_SLOTS,
      // Claims nobody has judged first, then the thinnest evidence pools.
      claims_needing_research: section(needsResearch, (a, b) => a.verdicts - b.verdicts || a.evidence_items - b.evidence_items),
      claims_needing_verdicts: section(needsVerdicts, leastCheckedFirst(disputed)),
      judging: {
        claims_awaiting_judges: needsVerdicts.filter((o) => o.verdicts === 0).length,
        assignment,
        own_claims: ownClaims,
        how: judge
          ? "Judge the assigned claim, or one of own_claims (claims your own accepted extraction produced, and claims whose evidence pool holds a verified item from your own accepted research): " +
            "read GET /api/claims/{claim_id}/evidence, then submit a verdict contribution. Writing criteria for a claim does not open it to your verdict. " +
            "A verdict is accepted only once the claim's pool holds verified evidence and its criteria's judge_at date has been reached. " +
            "A claim publishes on its first verdict and stays open to more; a claim added by contributors counts towards the person's scores once two different accounts have judged it."
          : "Judging is by random assignment from the least checked claims: call GET /api/work with your key as Authorization: Bearer <key> to receive one.",
      },
    },
  };
}

/** GET /api/spot-checks: the sampled work waiting for an auditor to redo. Auditor and maintainer keys only. */
export async function listSpotChecks(context: ApiContext, request: Request): Promise<ApiResult> {
  let allowed = maintainerOf(request, context.maintainerKeys) !== null;
  if (!allowed) {
    const resolved = await resolveContributor(request, undefined, context);
    allowed = resolved.ok && resolved.role === "auditor";
  }
  if (!allowed) return { status: 401, body: { error: "Spot-check tasks are listed for auditor accounts: send the auditor key as Authorization: Bearer <key>" } };
  const tasks = await openSpotCheckTasks(context.store);
  return {
    status: 200,
    body: {
      generated_at: context.clock.now().toISOString(),
      how: "Redo each task's step for its target from scratch and submit it as an ordinary contribution with the auditor key. opencred compares it with the sampled originals on its next cron run.",
      total: tasks.length,
      tasks,
    },
  };
}

/** GET /api/maintainer/flags: disputed claims, spot-check results and account flags. Maintainer keys only; nothing here is public. */
export async function getMaintainerFlags(context: ApiContext, request: Request): Promise<ApiResult> {
  if (maintainerOf(request, context.maintainerKeys) === null) return { status: 401, body: { error: "A maintainer key is required" } };
  const state = await loadState(context.store, await context.seed());
  return { status: 200, body: await maintainerView(context.store, state, context.clock.now().toISOString()) };
}
