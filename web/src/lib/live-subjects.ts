import {
  claimProvenance,
  decidePublication,
  isClaimScoreEligible,
  isGradedVerdict,
  isScoredClaimType,
  publicationLabel,
  scoreRanges,
  type CheckedClaim,
  type Claim as ClaimRecord,
  type Contribution,
  type Criteria,
  type Person,
  type ScoreRange as CoreScoreRange,
} from "@opencred/core";
import { isVerdictDisagreement, loadSpotCheckComparisons } from "./contributions/oversight";
import { loadEtakSeed, type SeedRecords } from "./contributions/seed";
import { contributionsByAccountName, currentCriteria, importedStepsFor, importedVerdictFor, judgementsFor, loadState, pooledEvidence, type ApiState } from "./contributions/state";
import { StorageNotConfiguredError, storeFromEnvironment, type RecordStore } from "./contributions/store";
import {
  getAllSubjects,
  resolveSubjectParam,
  type Claim,
  type ClaimChecked,
  type EvidenceItem,
  type ScoreRange,
  type ScoreRanges,
  type SlimSubject,
  type SubScore,
  type SubScoreKey,
  type Subject,
} from "./subjects";

/**
 * The subjects API, which person pages refresh themselves from, reads two sources: the static Etak import (web/src/data/subjects.json)
 * and the contribution store, where verdicts given through the contribution API live. This module
 * merges them on every read, so a claim shows as soon as it publishes and a person's scores are
 * recomputed with scoreRanges from @opencred/core whenever a claim publishes or a verdict changes.
 *
 * An imported claim counts with Etak Labs' verdict alone until a contributed verdict joins its panel.
 * From then on the publication rule decides its grade over the whole panel, Etak's verdict included,
 * and that grade is what the person's page shows and what their scores count.
 *
 * A contributed claim (one that was not imported) shows on the person's page as soon as it publishes,
 * and counts towards their scores only once verdicts from at least two different accounts are on its
 * panel under its current criteria (SCORE_MIN_ACCOUNTS_ON_CONTRIBUTED_CLAIM). Until then its label
 * says it is not yet counted. Accounts are told apart by their stable key, never by login, so one
 * account's verdicts from several models, or under a changed login, are one account's.
 *
 * Nothing is cached between requests, and the result depends only on the stored records. With no
 * published contributed verdict in the store, the result is the static import unchanged.
 */

export interface LiveSources {
  store: RecordStore;
  /** The imported records, Etak Labs' verdicts included. */
  seed(): Promise<SeedRecords>;
  now(): Date;
}

function sourcesFromEnvironment(): LiveSources {
  return { store: storeFromEnvironment(), seed: loadEtakSeed, now: () => new Date() };
}

/** How an imported Etak claim was checked while no contributed verdict has joined it: one verdict from Etak Labs' central pipeline, which did every step. */
export const IMPORTED_CHECKED: ClaimChecked = {
  verdicts: 1,
  model_families: [],
  one_contributor_did_every_step: true,
  source: "etak_import",
  text: "1 verdict, imported from Etak Labs' pipeline",
};

/** Different accounts whose verdicts a contributed claim needs on its panel before it counts towards its person's scores. */
export const SCORE_MIN_ACCOUNTS_ON_CONTRIBUTED_CLAIM = 2;

/** Added to the "how it was checked" label of a contributed claim that is shown and not yet counted towards its person's scores. */
export const NOT_YET_COUNTED_NOTE = "; not yet counted in scores: needs a verdict from a second account";

/** Added to the label of a claim sent in on its own whose document has not been extracted in full, once enough accounts have judged it. */
export const NOT_YET_COUNTED_SINGLE_NOTE = "; not yet counted in scores: its source has not been extracted in full";

/** Added to a claim's "how it was checked" label when Etak Labs' imported verdict is one of the verdicts counted. */
export const IMPORTED_VERDICT_NOTE = ", including 1 verdict imported from Etak Labs' pipeline";

/**
 * Shown in place of a rationale when the published grade rests on Etak Labs' imported verdict and the
 * static import does not carry that claim's evidence list: the imported rationale cites Etak's sources
 * by number, and those are not in opencred's evidence pool.
 */
export const IMPORTED_RATIONALE_NOT_SHOWN =
  "The published grade is the one given by the verdict imported from Etak Labs' pipeline. Its rationale cites sources that are not in opencred's evidence pool, so it is not shown here.";

function siteType(type: ClaimRecord["claim_type"]): Claim["type"] {
  return type === "factual" || type === "promise" ? type : "prediction";
}

function siteRange(range: Extract<CoreScoreRange, { status: "scored" }>): ScoreRange {
  return { midpoint: range.midpoint, range: range.range, confidence: range.confidence, inputs: range.inputs };
}

/** Criteria as the claim page prints them: the prose summary when there is one, otherwise the grade standards. */
function criteriaText(criteria: Criteria): string {
  return (
    criteria.summary ??
    Object.entries(criteria.grade_standards)
      .map(([grade, standard]) => grade.replace("_", " ") + ": " + standard)
      .join(" ")
  );
}

/** True when every evidence reference in the text (E1, E2, …) points inside a list of `count` items. */
function citesWithin(text: string, count: number): boolean {
  for (const match of text.matchAll(/\bE(\d+)\b/g)) {
    if (Number(match[1]) > count) return false;
  }
  return true;
}

interface LivePerson {
  person: Person;
  /** Published claims the static import does not show, newest first. */
  added: Claim[];
  /** How many of `added` are contributed claims, which the import's claim count does not include. */
  contributed: number;
  /**
   * Statically shown imported claims as their panels now stand, by claim id; null when the published
   * grade is unresolvable, which the site does not list.
   */
  replaced: Map<string, Claim | null>;
  /** What the scoring needs of the published contributed claims that count: those judged by enough different accounts. */
  checked: CheckedClaim[];
  /** What the scoring needs of the imported claims whose panel holds a contributed verdict, by claim id. */
  panels: Map<string, CheckedClaim>;
}

type VerdictContribution = Extract<Contribution, { kind: "verdict" }>;

/**
 * Published claims that hold at least one contributed verdict under their current criteria, by person:
 * contributed claims, and imported claims whose panel a contributor has joined. An imported claim with
 * no contributed verdict is not here; it stays as the static import has it.
 */
function publishedByPerson(state: ApiState, staticClaims: ReadonlyMap<string, Claim>, passedSpotChecks: ReadonlyMap<string, number>, at: string): Map<string, LivePerson> {
  const result = new Map<string, LivePerson>();
  // One account is one contributor in every claim's provenance, whatever login it used.
  const contributions = contributionsByAccountName(state);
  for (const [claimId, work] of state.workByClaim) {
    const claim = state.claims.get(claimId);
    const current = currentCriteria(state, claimId, at);
    const person = claim ? state.persons.get(claim.person_id) : undefined;
    if (!claim || !current || !person) continue;
    const verdicts = work
      .map((stored) => stored.contribution)
      .filter((c): c is VerdictContribution => c.kind === "verdict" && c.payload.criteria_id === current.criteria.id);
    if (verdicts.length === 0) continue;
    const judgements = judgementsFor(state, claimId, current.criteria.id);
    const decision = decidePublication(judgements);
    if (decision.status !== "published") continue;
    const imported = state.imported.claimIds.has(claimId);
    const graded = isGradedVerdict(decision.grade);
    if (!imported && !graded) continue;

    const label = publicationLabel(judgements);
    const entry: LivePerson = result.get(person.id) ?? { person, added: [], contributed: 0, replaced: new Map(), checked: [], panels: new Map() };
    result.set(person.id, entry);
    const score: CheckedClaim = {
      claim_type: claim.claim_type,
      grade: decision.grade,
      verdicts: label.verdicts,
      // Several verdicts from one account count once towards how well checked the claim is.
      contributors: label.contributors,
      model_families: label.model_families,
      spot_checks_passed: passedSpotChecks.get(claimId) ?? 0,
    };
    // A panel that holds a contributed verdict counts once two different accounts have judged it: a
    // claim one account alone has judged is shown, and waits for a second account. Etak Labs is one
    // such account, so an imported claim that carries its verdict counts as soon as a contributed
    // verdict joins; an imported claim with no Etak verdict on its panel waits like a contributed one.
    // label.contributors counts accounts by their stable key (judgementsFor).
    const enoughAccounts = label.contributors >= SCORE_MIN_ACCOUNTS_ON_CONTRIBUTED_CLAIM;
    // Single-claim rule: a claim sent in on its own counts only once its document has been extracted in
    // full, so a person's score is not built from hand-picked statements. An imported document carries
    // Etak Labs' full extraction.
    const fullyExtracted = imported || isClaimScoreEligible(claim, state.documents) || state.imported.extractions.has(claim.document_id);
    const counted = enoughAccounts && fullyExtracted;
    const notCountedNote = enoughAccounts ? NOT_YET_COUNTED_SINGLE_NOTE : NOT_YET_COUNTED_NOTE;
    // An imported claim counts on Etak Labs' extraction, as it does before any contributed verdict;
    // a contributed claim also needs opencred to have verified its quote.
    if (imported) {
      if (counted) entry.panels.set(claimId, score);
    } else if (counted && claim.quote_check.verified && isScoredClaimType(claim.claim_type)) entry.checked.push(score);

    const shown = staticClaims.get(claimId);
    if (!isGradedVerdict(decision.grade)) {
      if (shown) entry.replaced.set(claimId, null);
      continue;
    }

    const importedVerdict = importedVerdictFor(state, claimId, current.criteria.id);
    const provenance = claimProvenance(claim, contributions, importedStepsFor(state, claimId, current.criteria.id));
    const pool = pooledEvidence(state, claimId, at);
    const poolEvidence: EvidenceItem[] = pool.map((item) => ({ title: item.title ?? item.publisher ?? item.url, url: item.url, published: item.published_at?.date ?? null }));
    // The rationale shown is one the rule names as explaining the published grade
    // (rationale_judgement_ids), and only when its own judge gave that grade: where mixed was published
    // between two other grades, no rationale is shown under a grade its judge did not give.
    const gradeOf = new Map(judgements.map((judgement) => [judgement.id, judgement.grade]));
    const explains = (id: string) => decision.rationale_judgement_ids.includes(id) && gradeOf.get(id) === decision.grade;
    const supporting = verdicts.find((c) => explains(c.id));
    let rationale = "";
    let evidence = poolEvidence;
    if (supporting) {
      rationale = supporting.payload.rationale;
      pool.forEach((item, index) => {
        rationale = rationale.split(item.id).join("E" + (index + 1));
      });
    } else if (importedVerdict && explains(importedVerdict.id)) {
      if (shown) {
        // Etak's rationale numbers its own evidence list, so that list stays first and the pool follows it.
        rationale = shown.rationale;
        evidence = citesWithin(shown.rationale, shown.evidence.length) ? [...shown.evidence, ...poolEvidence] : shown.evidence;
      } else {
        rationale = IMPORTED_RATIONALE_NOT_SHOWN;
      }
    }
    const others = decision.shown_alongside.map((grade) => grade.replace("_", " ")).join(", ");
    const note = [others ? "Other verdicts: " + others : null, decision.insufficient_evidence_note, decision.not_yet_due_note].filter(Boolean).join(". ");
    const checked: ClaimChecked = {
      verdicts: label.verdicts,
      model_families: label.model_families,
      one_contributor_did_every_step: provenance.one_contributor_did_every_step,
      source: "contributions",
      text:
        label.text +
        (importedVerdict ? IMPORTED_VERDICT_NOTE : "") +
        (provenance.one_contributor_did_every_step ? ", one contributor did every step" : "") +
        (counted ? "" : notCountedNote),
      ...(counted ? {} : { counted_in_scores: false as const }),
    };
    const publishedAt = verdicts.map((c) => c.submitted_at).sort().at(-1) ?? null;

    if (shown) {
      entry.replaced.set(claimId, {
        ...shown,
        outcome: decision.grade,
        rationale,
        resolution_criteria: current.criteria.origin ? shown.resolution_criteria : criteriaText(current.criteria),
        judges_disagree: note !== "" || shown.judges_disagree,
        disagreement_note: note || shown.disagreement_note,
        evidence,
        checked,
        published_at: publishedAt,
      });
      continue;
    }
    const document = state.documents.get(claim.document_id);
    entry.added.push({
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
      resolution_criteria: criteriaText(current.criteria),
      judges_disagree: note !== "",
      disagreement_note: note || null,
      quote_verified: claim.quote_check.verified,
      evidence,
      checked,
      published_at: publishedAt,
    });
    if (!imported) entry.contributed++;
  }
  for (const entry of result.values()) entry.added.sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? "") || a.id.localeCompare(b.id));
  return result;
}

/**
 * A subject as its panels now stand: published claims the import does not show added on top, shown
 * imported claims replaced where a contributed verdict joined them, and scores recomputed over the
 * person's imported claims and those of their contributed claims that count (live.checked).
 */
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
  const kept = (base?.claims ?? []).flatMap((claim) => {
    const replacement = live.replaced.get(claim.id);
    if (replacement === null) return [];
    return [replacement ?? { ...claim, checked: claim.checked ?? IMPORTED_CHECKED }];
  });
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
    // The import's count already includes every imported claim, shown or not.
    n_total_claims: base ? base.n_total_claims + live.contributed : live.added.length,
    sub_scores: subScores,
    score_ranges: scoreRangesOut,
    claims: [...live.added, ...kept],
  };
}

function withImportedLabels(subject: Subject): Subject {
  return { ...subject, claims: subject.claims.map((claim) => ({ ...claim, checked: claim.checked ?? IMPORTED_CHECKED })) };
}

/**
 * Every subject: the Etak import with published contributed verdicts merged in, plus people who exist
 * only in the contribution store. A person none of whose claims holds a published contributed verdict
 * is returned exactly as the static import has them. Falls back to the static import alone when no
 * record store is configured.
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
  const staticClaims = new Map(statics.flatMap((subject) => subject.claims.map((claim) => [claim.id, claim] as const)));
  const live = publishedByPerson(state, staticClaims, passed, at);
  if (live.size === 0) return statics.map(withImportedLabels);

  // A person's imported claims as the scoring reads them: the panel's grade where a contributed verdict
  // has joined, otherwise Etak Labs' verdict alone. Imported claims without any verdict do not count.
  const importedFor = (entry: LivePerson): CheckedClaim[] => {
    const result: CheckedClaim[] = [];
    for (const claim of seed.claims) {
      if (claim.person_id !== entry.person.id) continue;
      const panel = entry.panels.get(claim.id);
      const verdict = state.imported.verdicts.get(claim.id);
      if (panel) result.push(panel);
      else if (verdict) result.push({ claim_type: claim.claim_type, grade: verdict.grade, verdicts: 1, model_families: [null], spot_checks_passed: 0 });
    }
    return result;
  };

  const merged = statics.map((subject) => {
    const entry = live.get(subject.id);
    return entry ? merge(subject, entry, importedFor(entry), at) : withImportedLabels(subject);
  });
  const staticIds = new Set(statics.map((subject) => subject.id));
  for (const [personId, entry] of live) {
    if (!staticIds.has(personId)) merged.push(merge(null, entry, importedFor(entry), at));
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

/** A subject without its claims, as GET /api/subjects lists it, with every public handle a client matches people by. */
export type LiveSlimSubject = SlimSubject & { linkedin_slug: string | null };

export async function getLiveSlimSubjects(sources?: LiveSources): Promise<LiveSlimSubject[]> {
  return (await getLiveSubjects(sources)).map((s) => ({
    id: s.id,
    slug: s.slug,
    name: s.name,
    role: s.role,
    group: s.group,
    avatar: s.avatar,
    x_handle: s.x_handle,
    linkedin_slug: s.linkedin_slug ?? null,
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
