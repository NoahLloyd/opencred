import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import {
  claimProvenance,
  isGradedVerdict,
  isScoredClaimType,
  publicationLabel,
  scoreRanges,
  type CheckedClaim,
  type Claim as ClaimRecord,
  type Person,
  type ScoreRange as CoreScoreRange,
  type VerdictGrade,
} from "@opencred/core";
import { isVerdictDisagreement, loadSpotCheckComparisons } from "./contributions/oversight";
import { loadEtakSeed, seedFilePath, type SeedRecords } from "./contributions/seed";
import { currentCriteria, judgementsFor, loadState, pooledEvidence, publicationFor, type ApiState } from "./contributions/state";
import { StorageNotConfiguredError, storeFromEnvironment, type RecordStore } from "./contributions/store";
import {
  getAllSubjects,
  resolveSubjectParam,
  type Claim,
  type ClaimChecked,
  type ScoreRange,
  type ScoreRanges,
  type SlimSubject,
  type SubScore,
  type SubScoreKey,
  type Subject,
} from "./subjects";

/**
 * The subjects API, which person pages refresh themselves from, reads two sources: the static Etak import (web/src/data/subjects.json)
 * and the contribution store, where claims published through the contribution API live. This module
 * merges them on every read, so a claim shows as soon as it publishes and a person's scores are
 * recomputed with scoreRanges from @opencred/core whenever a claim publishes or a verdict changes.
 * Nothing is cached between requests, and the result depends only on the stored records.
 */

const gunzipAsync = promisify(gunzip);
const ETAK_VERDICTS = new URL("../../../data/etak/verdicts.json.gz", import.meta.url);

let etakGrades: Promise<Map<string, VerdictGrade>> | null = null;

/** The imported Etak verdict grade of each seed claim, read once per server instance. */
function loadEtakGrades(): Promise<Map<string, VerdictGrade>> {
  etakGrades ??= (async () => {
    const verdicts = JSON.parse((await gunzipAsync(await readFile(seedFilePath(ETAK_VERDICTS)))).toString("utf8")) as { claim_id: string; grade: VerdictGrade }[];
    return new Map(verdicts.map((verdict) => [verdict.claim_id, verdict.grade]));
  })().catch((error: unknown) => {
    etakGrades = null;
    throw error;
  });
  return etakGrades;
}

export interface LiveSources {
  store: RecordStore;
  seed(): Promise<SeedRecords>;
  /** Imported verdict grades by seed claim id. */
  importedGrades(): Promise<Map<string, VerdictGrade>>;
  now(): Date;
}

function sourcesFromEnvironment(): LiveSources {
  return { store: storeFromEnvironment(), seed: loadEtakSeed, importedGrades: loadEtakGrades, now: () => new Date() };
}

/** How an imported Etak claim was checked: one verdict from Etak Labs' central pipeline, which did every step. */
export const IMPORTED_CHECKED: ClaimChecked = {
  verdicts: 1,
  model_families: [],
  one_contributor_did_every_step: true,
  source: "etak_import",
  text: "1 verdict, imported from Etak Labs' pipeline",
};

function siteType(type: ClaimRecord["claim_type"]): Claim["type"] {
  return type === "factual" || type === "promise" ? type : "prediction";
}

function siteRange(range: Extract<CoreScoreRange, { status: "scored" }>): ScoreRange {
  return { midpoint: range.midpoint, range: range.range, confidence: range.confidence, inputs: range.inputs };
}

interface LivePerson {
  person: Person;
  claims: Claim[];
  checked: CheckedClaim[];
}

/** Published contributed claims by person, as the site shows them, with what the scoring needs. */
function publishedByPerson(state: ApiState, seedClaimIds: ReadonlySet<string>, passedSpotChecks: ReadonlyMap<string, number>, at: string): Map<string, LivePerson> {
  const result = new Map<string, LivePerson>();
  const contributions = state.contributions.map((stored) => stored.contribution);
  for (const claim of state.claims.values()) {
    if (seedClaimIds.has(claim.id)) continue;
    const decision = publicationFor(state, claim.id, at);
    const current = currentCriteria(state, claim.id, at);
    const person = state.persons.get(claim.person_id);
    if (!decision || decision.status !== "published" || !current || !person || !isGradedVerdict(decision.grade)) continue;

    const judgements = judgementsFor(state, claim.id, current.criteria.id);
    const label = publicationLabel(judgements);
    const provenance = claimProvenance(claim, contributions);
    const evidence = pooledEvidence(state, claim.id, at);
    const verdicts = (state.workByClaim.get(claim.id) ?? []).map((stored) => stored.contribution).filter((c) => c.kind === "verdict" && c.payload.criteria_id === current.criteria.id);
    const supporting = verdicts.find((c) => decision.supporting_judgement_ids.includes(c.id));
    let rationale = supporting?.kind === "verdict" ? supporting.payload.rationale : "";
    evidence.forEach((item, index) => {
      rationale = rationale.split(item.id).join("E" + (index + 1));
    });
    const document = state.documents.get(claim.document_id);
    const others = decision.shown_alongside.map((grade) => grade.replace("_", " ")).join(", ");
    const note = [others ? "Other verdicts: " + others : null, decision.insufficient_evidence_note].filter(Boolean).join(". ");
    const publishedAt = verdicts.map((c) => c.submitted_at).sort().at(-1) ?? null;

    const entry = result.get(person.id) ?? { person, claims: [], checked: [] };
    entry.claims.push({
      id: claim.id,
      type: siteType(claim.claim_type),
      outcome: decision.grade,
      quote: claim.quote,
      proposition: claim.proposition,
      said_on: claim.said_on?.date ?? null,
      source_title: document?.title ?? "",
      source_url: document?.url ?? "",
      ...(document?.archive_url?.startsWith("https://web.archive.org/") ? { source_archive_url: document.archive_url } : {}),
      rationale,
      resolution_criteria: Object.entries(current.criteria.grade_standards)
        .map(([grade, standard]) => grade.replace("_", " ") + ": " + standard)
        .join(" "),
      judges_disagree: note !== "",
      disagreement_note: note || null,
      quote_verified: claim.quote_check.verified,
      evidence: evidence.map((item) => ({ title: item.title ?? item.publisher ?? item.url, url: item.url, published: item.published_at?.date ?? null })),
      checked: {
        verdicts: label.verdicts,
        model_families: label.model_families,
        one_contributor_did_every_step: provenance.one_contributor_did_every_step,
        source: "contributions",
        text: label.text + (provenance.one_contributor_did_every_step ? ", one contributor did every step" : ""),
      },
      published_at: publishedAt,
    });
    if (claim.quote_check.verified && isScoredClaimType(claim.claim_type)) {
      entry.checked.push({
        claim_type: claim.claim_type,
        grade: decision.grade,
        verdicts: label.verdicts,
        model_families: label.model_families,
        spot_checks_passed: passedSpotChecks.get(claim.id) ?? 0,
      });
    }
    result.set(person.id, entry);
  }
  for (const entry of result.values()) entry.claims.sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? "") || a.id.localeCompare(b.id));
  return result;
}

/** A subject with its published contributed claims added and its scores recomputed over both sources. */
function merge(base: Subject | null, live: LivePerson, imported: readonly CheckedClaim[], at: string): Subject {
  const ranges = scoreRanges([...imported, ...live.checked]);
  const overall = ranges.overall;
  const subScores: Partial<Record<SubScoreKey, SubScore>> = {};
  const scoreRangesOut: ScoreRanges = {
    overall:
      overall.status === "scored"
        ? siteRange(overall)
        : { midpoint: 50, range: [0, 100], confidence: "low", inputs: overall.inputs },
  };
  for (const key of ["factual", "prediction", "promise", "guidance"] as const) {
    const range = ranges.by_type[key];
    if (range.status !== "scored") continue;
    subScores[key] = { score: range.midpoint, interval_80: range.range, n_resolved: range.inputs.n_resolved, confidence: range.record_confidence };
    scoreRangesOut[key] = siteRange(range);
  }
  const { person } = live;
  const claims = [...live.claims, ...(base?.claims ?? []).map((claim) => ({ ...claim, checked: claim.checked ?? IMPORTED_CHECKED }))];
  return {
    id: person.id,
    slug: person.slug,
    name: person.name,
    kind: base?.kind ?? "person",
    role: base?.role ?? person.role ?? "",
    group: base?.group ?? "commentators",
    description: base?.description ?? person.description ?? "",
    avatar: base?.avatar ?? null,
    x_handle: base?.x_handle ?? person.public_links?.x_handle ?? null,
    linkedin_slug: base?.linkedin_slug ?? person.public_links?.linkedin_slug ?? null,
    bluesky_handle: base?.bluesky_handle ?? person.public_links?.bluesky_handle ?? null,
    report_id: base?.report_id ?? "",
    etak_url: base?.etak_url ?? "",
    generated_at: at,
    score: scoreRangesOut.overall.midpoint,
    interval_80: scoreRangesOut.overall.range,
    confidence: overall.status === "scored" ? overall.record_confidence : "low",
    insufficient_record: overall.status !== "scored",
    n_resolved: overall.inputs.n_resolved,
    n_total_claims: (base?.n_total_claims ?? 0) + live.claims.length,
    sub_scores: subScores,
    score_ranges: scoreRangesOut,
    claims,
  };
}

function withImportedLabels(subject: Subject): Subject {
  return { ...subject, claims: subject.claims.map((claim) => ({ ...claim, checked: claim.checked ?? IMPORTED_CHECKED })) };
}

/**
 * Every subject: the Etak import with published contributions merged in, plus people who exist only
 * in the contribution store. Falls back to the static import alone when no record store is configured.
 */
export async function getLiveSubjects(sources: LiveSources = sourcesFromEnvironment()): Promise<Subject[]> {
  const statics = getAllSubjects();
  let state: ApiState;
  let seed: SeedRecords;
  let comparisons;
  try {
    seed = await sources.seed();
    state = await loadState(sources.store, seed);
    comparisons = await loadSpotCheckComparisons(sources.store);
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) return statics.map(withImportedLabels);
    throw error;
  }
  const at = sources.now().toISOString();
  const passed = new Map<string, number>();
  for (const comparison of comparisons) {
    const [kind, claimId] = comparison.task_id.split(":");
    if (kind !== "verdict" || !claimId || comparison.results.length === 0 || comparison.results.some(isVerdictDisagreement)) continue;
    passed.set(claimId, (passed.get(claimId) ?? 0) + 1);
  }
  const live = publishedByPerson(state, new Set(seed.claims.map((claim) => claim.id)), passed, at);
  if (live.size === 0) return statics.map(withImportedLabels);

  const grades = await sources.importedGrades();
  const importedFor = (personId: string): CheckedClaim[] =>
    seed.claims
      .filter((claim) => claim.person_id === personId && grades.has(claim.id))
      .map((claim) => ({ claim_type: claim.claim_type, grade: grades.get(claim.id)!, verdicts: 1, model_families: [null], spot_checks_passed: 0 }));

  const merged = statics.map((subject) => {
    const entry = live.get(subject.id);
    return entry ? merge(subject, entry, importedFor(subject.id), at) : withImportedLabels(subject);
  });
  const staticIds = new Set(statics.map((subject) => subject.id));
  for (const [personId, entry] of live) {
    if (!staticIds.has(personId)) merged.push(merge(null, entry, importedFor(personId), at));
  }
  return merged.sort((a, b) => b.score - a.score);
}

/** Resolves a slug, X handle or LinkedIn slug to a live subject, as resolveSubjectParam does for the static import. */
export async function resolveLiveSubjectParam(rawParam: string, sources?: LiveSources): Promise<{ subject: Subject; isAlias: boolean } | null> {
  const subjects = await getLiveSubjects(sources);
  const fromStatic = resolveSubjectParam(rawParam);
  if (fromStatic) {
    const subject = subjects.find((candidate) => candidate.id === fromStatic.subject.id) ?? fromStatic.subject;
    return { subject, isAlias: fromStatic.isAlias };
  }
  const cleaned = decodeURIComponent(rawParam).trim().replace(/^@/, "").toLowerCase();
  if (!cleaned) return null;
  const bySlug = subjects.find((subject) => subject.slug.toLowerCase() === cleaned);
  if (bySlug) return { subject: bySlug, isAlias: rawParam !== bySlug.slug };
  const byHandle = subjects.find((subject) => subject.x_handle?.toLowerCase() === cleaned || subject.linkedin_slug?.toLowerCase() === cleaned || subject.bluesky_handle?.toLowerCase() === cleaned);
  return byHandle ? { subject: byHandle, isAlias: true } : null;
}

export async function getLiveSlimSubjects(sources?: LiveSources): Promise<SlimSubject[]> {
  return (await getLiveSubjects(sources)).map((s) => ({
    id: s.id,
    slug: s.slug,
    name: s.name,
    role: s.role,
    group: s.group,
    avatar: s.avatar,
    x_handle: s.x_handle,
    bluesky_handle: s.bluesky_handle ?? null,
    score: s.score,
    interval_80: s.interval_80,
    confidence: s.confidence,
    n_resolved: s.n_resolved,
    sub_scores: s.sub_scores,
    score_ranges: s.score_ranges,
    ...(s.insufficient_record ? { insufficient_record: true } : {}),
  }));
}
