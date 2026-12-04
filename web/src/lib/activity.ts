import { decidePublication, isGradedVerdict, modelFamilyOf, type Contribution, type Criteria, type VerdictGrade } from "@opencred/core";
import { IMPORTED_CONTRIBUTOR, type SeedRecords } from "./contributions/seed";
import {
  claimIdFor,
  currentCriteria,
  entersRecord,
  evidenceIdFor,
  importedVerdictFor,
  importedWork,
  contributionsByAccountName,
  judgementsFor,
  type ApiState,
} from "./contributions/state";

/**
 * Who is contributing to opencred and what they have added, computed from the API state: how many
 * contributors were active lately, how large the public record is, a leaderboard of contributors and
 * the latest contributions. GET /api/activity returns it. Nothing on the site reads it yet: the home
 * page still shows illustrations, and docs/activity-data.md says how to switch them over.
 *
 * What counts is what enters the record (entersRecord): contributions whose checks did not fail, from
 * ordinary contributors. An auditor's spot-check re-runs and failed contributions count nowhere.
 * Etak Labs counts as a contributor through its imported work, which has no stored contributions.
 *
 * Judges stay blind to each other until a claim publishes, so a verdict contribution is named only
 * once it sits on the panel of a published claim. Before that it shows in no leaderboard row, event
 * or last-contribution time; it adds only to the counts of active and all-time contributors, which
 * name nobody. A contributor is named by their public handle and nothing else: no key, GitHub id or
 * other identity field leaves this module.
 */

/** The steps a contribution can be, in pipeline order: the kinds of the Contribution schema. */
export const ACTIVITY_STEPS = ["source", "extraction", "criteria", "criteria_review", "research", "verdict"] as const;
export type ActivityStep = (typeof ACTIVITY_STEPS)[number];

/** List sizes for the leaderboard and the recent events. */
export const DEFAULT_ACTIVITY_LIMIT = 10;
export const MAX_ACTIVITY_LIMIT = 50;

/** The rule the leaderboard is ranked by, returned with it so no reader has to guess. */
export const LEADERBOARD_RANKED_BY =
  "Total accepted contributions, most first; equal totals in order of handle. A verdict counts once its claim has published.";

/** The windows contributors are counted as active in, in milliseconds. */
const ACTIVE_WINDOWS = {
  last_hour: 60 * 60 * 1000,
  last_24_hours: 24 * 60 * 60 * 1000,
  last_7_days: 7 * 24 * 60 * 60 * 1000,
  last_30_days: 30 * 24 * 60 * 60 * 1000,
} as const;
type ActiveWindow = keyof typeof ACTIVE_WINDOWS;

/** A count split by where the work came from: the Etak import, or the contribution API. */
export interface SplitCount {
  total: number;
  imported: number;
  contributed: number;
}

export interface LeaderboardRow {
  rank: number;
  /** The contributor's public handle. */
  contributor: string;
  /** True when the row's work reached the record through an import: Etak Labs. */
  imported: boolean;
  /** The sum of `steps`. */
  total: number;
  /**
   * Accepted contributions by step. Imported work counts one per imported record of the step: an
   * extraction for each imported document that has claims, a criteria for each imported criteria
   * record, a verdict for each imported verdict on a published claim's panel.
   */
  steps: Record<ActivityStep, number>;
  /** Claims in the record that came from this contributor's extractions. */
  claims_extracted: number;
  /** Known model families among the counted contributions, sorted; model names are as the contributor declared them. */
  model_families: string[];
  /** When the latest counted contribution was submitted; null for imported work, which carries no submission times. */
  last_contribution_at: string | null;
}

export interface ActivityEvent {
  /** The contribution's id. */
  id: string;
  step: ActivityStep;
  /** The contributor's public handle. */
  contributor: string;
  /** When the contribution was submitted. */
  at: string;
  /** The person the contribution is about; null when their record cannot be found. */
  person: { id: string; slug: string; name: string } | null;
  /** The claim worked on; null for a source or an extraction, which concern a person's documents. */
  claim_id: string | null;
  /** The grade this judge gave; on verdict events only. */
  grade?: VerdictGrade;
  /** The grade the claim is published with at generated_at, which the whole panel decides; on verdict events only. */
  published_grade?: VerdictGrade;
  /** The model's family as opencred recognises it from the declared model name, or null. */
  model_family: string | null;
  /** The name of the harness the contributor declared, such as "claude-code". */
  harness: string;
}

export interface ActivitySummary {
  generated_at: string;
  contributors: {
    /** Distinct accounts with a contribution that entered the record within each window ending at generated_at. */
    active: Record<ActiveWindow, number>;
    /** Everyone who has contributed: accounts through the API, and Etak Labs through the import. */
    all_time: SplitCount;
  };
  totals: {
    /** Claims the publication rule has published; imported or contributed by where the claim came from. */
    published_claims: SplitCount;
    /** Published claims whose published grade is one of the five grades: every published claim that is not unresolvable. */
    resolved_claims: SplitCount;
    /** Verdicts on the panels of published claims. */
    verdicts: SplitCount;
    /** Verified evidence items in opencred's pool. The import's evidence is not in the pool, so none is imported. */
    evidence_items: SplitCount;
    /** People with at least one published claim; imported or contributed by where the person's record came from. */
    people_covered: SplitCount;
  };
  leaderboard: {
    ranked_by: string;
    /** How many contributors are ranked, of whom `rows` holds the first `limit`. */
    contributors: number;
    rows: LeaderboardRow[];
  };
  /** The latest contributions that entered the record, of every step, newest first. */
  recent: ActivityEvent[];
  /** The latest verdicts on published claims, newest first: the verdict events of `recent`, continued further back. */
  recent_verdicts: ActivityEvent[];
}

/**
 * The list size for a `limit` query value: a whole number from 1 to MAX_ACTIVITY_LIMIT. Anything
 * else is the default, and a larger number is the cap.
 */
export function activityLimit(value: string | number | null | undefined): number {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isInteger(n) && n > 0 ? Math.min(n, MAX_ACTIVITY_LIMIT) : DEFAULT_ACTIVITY_LIMIT;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function byId<T extends { id: string }>(records: readonly T[]): Map<string, T> {
  return new Map(records.map((record) => [record.id, record]));
}

function split(imported: number, contributed: number): SplitCount {
  return { total: imported + contributed, imported, contributed };
}

/** What the import contributes while no stored contribution touches it. */
export interface ImportedBaseline {
  /** Ids of the imported people. */
  personIds: ReadonlySet<string>;
  /** Imported claims the import alone publishes, each on Etak Labs' one verdict: true when the grade is one of the five, false when it is unresolvable. */
  publishedClaims: ReadonlyMap<string, boolean>;
  /** How many of those claims have one of the five grades. */
  resolvedClaims: number;
  /** How many of those claims each person has, by person id. */
  publishedByPerson: ReadonlyMap<string, number>;
  /** Imported documents that have claims: Etak Labs' extractions. */
  extractions: number;
  /** Imported claims. */
  claims: number;
  /** Imported criteria records. */
  criteria: number;
}

/**
 * The API state of the seed with an empty store: what loadState returns before any contribution.
 * Built here, without a store, so the import can be read once per process.
 */
export function seedOnlyState(seed: SeedRecords): ApiState {
  const criteriaByClaim = new Map<string, Criteria[]>();
  for (const record of seed.criteria) {
    const list = criteriaByClaim.get(record.claim_id);
    if (list) list.push(record);
    else criteriaByClaim.set(record.claim_id, [record]);
  }
  return {
    persons: byId(seed.persons),
    documents: byId(seed.documents),
    claims: byId(seed.claims),
    criteria: byId(seed.criteria),
    criteriaAuthors: new Map(seed.criteria.map((record) => [record.id, IMPORTED_CONTRIBUTOR])),
    evidence: new Map(),
    contributions: [],
    criteriaByClaim,
    workByClaim: new Map(),
    imported: importedWork(seed),
  };
}

/**
 * The time the import is read at. Imported criteria count as accepted from their submission, which
 * lies before the import was made, so every time after the import gives the same answer and the
 * latest time stands for all of them.
 */
const AFTER_THE_IMPORT = "9999-12-31T23:59:59.999Z";

const baselineBySeed = new WeakMap<SeedRecords, ImportedBaseline>();

/**
 * What the import alone adds to the totals, found with the same publication rule as everything else
 * and computed once per seed: the seed is read once per server instance and holds some 28,000
 * claims, so no request walks it again.
 */
export function importedBaseline(seed: SeedRecords): ImportedBaseline {
  const known = baselineBySeed.get(seed);
  if (known) return known;
  const state = seedOnlyState(seed);
  const publishedClaims = new Map<string, boolean>();
  const publishedByPerson = new Map<string, number>();
  // With an empty store a claim can publish only on its imported verdict.
  for (const claimId of state.imported.verdicts.keys()) {
    const claim = state.claims.get(claimId);
    const panel = panelOf(state, claimId, AFTER_THE_IMPORT);
    if (!claim || !panel.published) continue;
    publishedClaims.set(claimId, isResolved(panel));
    publishedByPerson.set(claim.person_id, (publishedByPerson.get(claim.person_id) ?? 0) + 1);
  }
  const baseline: ImportedBaseline = {
    personIds: new Set(seed.persons.map((person) => person.id)),
    publishedClaims,
    resolvedClaims: [...publishedClaims.values()].filter(Boolean).length,
    publishedByPerson,
    extractions: state.imported.extractions.size,
    claims: seed.claims.length,
    criteria: seed.criteria.length,
  };
  baselineBySeed.set(seed, baseline);
  return baseline;
}

/** A claim's panel as it stands: whether it has published and, when it has, the verdicts on it. */
interface Panel {
  published: boolean;
  /** The published grade; null while the claim is unpublished. */
  grade: VerdictGrade | null;
  /** Ids of the verdict contributions on the published panel. */
  contributedVerdictIds: ReadonlySet<string>;
  /** True when Etak Labs' imported verdict is on the published panel. */
  importedVerdict: boolean;
}

const UNPUBLISHED: Panel = { published: false, grade: null, contributedVerdictIds: new Set(), importedVerdict: false };

/** True when the panel's published grade is one of the five grades: published, and not unresolvable. */
function isResolved(panel: Panel): boolean {
  return panel.grade !== null && isGradedVerdict(panel.grade);
}

function panelOf(state: ApiState, claimId: string, at: string): Panel {
  const current = currentCriteria(state, claimId, at);
  if (!current) return UNPUBLISHED;
  const judgements = judgementsFor(state, claimId, current.criteria.id);
  const decision = decidePublication(judgements);
  if (decision.status !== "published") return UNPUBLISHED;
  const imported = importedVerdictFor(state, claimId, current.criteria.id);
  return {
    published: true,
    grade: decision.grade,
    contributedVerdictIds: new Set(judgements.filter((judgement) => judgement.id !== imported?.id).map((judgement) => judgement.id)),
    importedVerdict: imported !== null,
  };
}

interface Tally {
  steps: Record<ActivityStep, number>;
  claimsExtracted: number;
  families: Set<string>;
  last: string | null;
}

function emptySteps(): Record<ActivityStep, number> {
  return { source: 0, extraction: 0, criteria: 0, criteria_review: 0, research: 0, verdict: 0 };
}

function totalOf(steps: Record<ActivityStep, number>): number {
  return ACTIVITY_STEPS.reduce((sum, step) => sum + steps[step], 0);
}

/** The person and claim a contribution is about. */
function subjectOf(state: ApiState, contribution: Contribution): Pick<ActivityEvent, "person" | "claim_id"> {
  const onPerson = contribution.kind === "source" || contribution.kind === "extraction";
  const claimId = onPerson ? null : contribution.payload.claim_id;
  const personId = onPerson ? contribution.payload.person_id : state.claims.get(contribution.payload.claim_id)?.person_id;
  const person = personId === undefined ? undefined : state.persons.get(personId);
  return { person: person ? { id: person.id, slug: person.slug, name: person.name } : null, claim_id: claimId };
}

/**
 * The activity summary at a given time. `state` must have been loaded from `seed` (loadState), and
 * `at` is taken to be later than the import. The cost follows the stored contributions and the
 * claims they touch, not the size of the import: see importedBaseline.
 */
export function activitySummary(state: ApiState, seed: SeedRecords, at: Date, options: { limit?: number } = {}): ActivitySummary {
  const limit = activityLimit(options.limit);
  const atIso = at.toISOString();
  const atTime = at.getTime();
  const baseline = importedBaseline(seed);
  // An account is one contributor whatever login it used: each contribution is read under the
  // latest name its account contributed under (contributionsByAccountName).
  const byAccountName = contributionsByAccountName(state);
  const accepted = state.contributions.flatMap((stored, index) => (entersRecord(stored) ? [byAccountName[index]!] : []));

  // Only a criteria record or a verdict can change whether a claim is published, so these are the
  // only claims whose panels can differ from what the import alone gives.
  const panels = new Map<string, Panel>();
  for (const contribution of accepted) {
    if (contribution.kind !== "criteria" && contribution.kind !== "verdict") continue;
    const claimId = contribution.payload.claim_id;
    if (!panels.has(claimId)) panels.set(claimId, panelOf(state, claimId, atIso));
  }
  /** False for a verdict that is not on a published panel: its judge is not named. */
  const named = (contribution: Contribution): boolean =>
    contribution.kind !== "verdict" || (panels.get(contribution.payload.claim_id)?.contributedVerdictIds.has(contribution.id) ?? false);

  const everyone = new Set<string>();
  const active: Record<ActiveWindow, Set<string>> = {
    last_hour: new Set(),
    last_24_hours: new Set(),
    last_7_days: new Set(),
    last_30_days: new Set(),
  };
  const tallies = new Map<string, Tally>();
  let evidenceItems = 0;
  for (const contribution of accepted) {
    everyone.add(contribution.contributor);
    const age = atTime - Date.parse(contribution.submitted_at);
    for (const window of Object.keys(ACTIVE_WINDOWS) as ActiveWindow[]) {
      if (age >= 0 && age < ACTIVE_WINDOWS[window]) active[window].add(contribution.contributor);
    }
    if (contribution.kind === "research") {
      contribution.payload.evidence.forEach((_, index) => {
        if (state.evidence.has(evidenceIdFor(contribution.id, index))) evidenceItems++;
      });
    }
    if (!named(contribution)) continue;
    const tally = tallies.get(contribution.contributor) ?? { steps: emptySteps(), claimsExtracted: 0, families: new Set<string>(), last: null };
    tallies.set(contribution.contributor, tally);
    tally.steps[contribution.kind]++;
    if (contribution.kind === "extraction") {
      contribution.payload.claims.forEach((_, index) => {
        if (state.claims.has(claimIdFor(contribution.id, index))) tally.claimsExtracted++;
      });
    }
    const family = modelFamilyOf(contribution.model);
    if (family !== null) tally.families.add(family);
    // Contributions are stored oldest first, so the last one seen is the latest.
    tally.last = contribution.submitted_at;
  }

  // Totals: what the import alone publishes, with every claim the store touches taken out and
  // counted again as its panel now stands.
  let importedClaims = baseline.publishedClaims.size;
  let importedResolved = baseline.resolvedClaims;
  let importedVerdicts = baseline.publishedClaims.size;
  let contributedClaims = 0;
  let contributedResolved = 0;
  let contributedVerdicts = 0;
  const publishedByPerson = new Map(baseline.publishedByPerson);
  for (const [claimId, panel] of panels) {
    const personId = state.claims.get(claimId)?.person_id;
    const bump = (by: number) => {
      if (personId !== undefined) publishedByPerson.set(personId, (publishedByPerson.get(personId) ?? 0) + by);
    };
    const before = baseline.publishedClaims.get(claimId);
    if (before !== undefined) {
      importedClaims--;
      if (before) importedResolved--;
      importedVerdicts--;
      bump(-1);
    }
    if (!panel.published) continue;
    if (state.imported.claimIds.has(claimId)) {
      importedClaims++;
      if (isResolved(panel)) importedResolved++;
    } else {
      contributedClaims++;
      if (isResolved(panel)) contributedResolved++;
    }
    if (panel.importedVerdict) importedVerdicts++;
    contributedVerdicts += panel.contributedVerdictIds.size;
    bump(1);
  }
  let importedPeople = 0;
  let contributedPeople = 0;
  for (const [personId, count] of publishedByPerson) {
    if (count <= 0) continue;
    if (baseline.personIds.has(personId)) importedPeople++;
    else contributedPeople++;
  }

  // Etak Labs' row: its imported extractions, criteria and the verdicts of its that sit on published panels.
  const importedSteps = { ...emptySteps(), extraction: baseline.extractions, criteria: baseline.criteria, verdict: importedVerdicts };
  const hasImportedWork = baseline.claims > 0 || totalOf(importedSteps) > 0;
  const rows: Omit<LeaderboardRow, "rank">[] = [];
  for (const [contributor, tally] of tallies) {
    if (contributor === IMPORTED_CONTRIBUTOR && hasImportedWork) continue;
    rows.push({
      contributor,
      imported: false,
      total: totalOf(tally.steps),
      steps: tally.steps,
      claims_extracted: tally.claimsExtracted,
      model_families: [...tally.families].sort(compareStrings),
      last_contribution_at: tally.last,
    });
  }
  if (hasImportedWork) {
    // The handle is reserved, so no account contributes under it; a record stored before sign-in
    // existed could, and its work is then added to the same row.
    const own = tallies.get(IMPORTED_CONTRIBUTOR);
    const steps = emptySteps();
    for (const step of ACTIVITY_STEPS) steps[step] = importedSteps[step] + (own?.steps[step] ?? 0);
    rows.push({
      contributor: IMPORTED_CONTRIBUTOR,
      imported: true,
      total: totalOf(steps),
      steps,
      claims_extracted: baseline.claims + (own?.claimsExtracted ?? 0),
      model_families: own ? [...own.families].sort(compareStrings) : [],
      last_contribution_at: own?.last ?? null,
    });
  }
  rows.sort((a, b) => b.total - a.total || compareStrings(a.contributor, b.contributor));

  const eventOf = (contribution: Contribution): ActivityEvent => {
    const publishedGrade = contribution.kind === "verdict" ? panels.get(contribution.payload.claim_id)?.grade : null;
    return {
      id: contribution.id,
      step: contribution.kind,
      contributor: contribution.contributor,
      at: contribution.submitted_at,
      ...subjectOf(state, contribution),
      ...(contribution.kind === "verdict" ? { grade: contribution.payload.grade } : {}),
      ...(publishedGrade ? { published_grade: publishedGrade } : {}),
      model_family: modelFamilyOf(contribution.model),
      harness: contribution.harness.name,
    };
  };
  const recent: ActivityEvent[] = [];
  const recentVerdicts: ActivityEvent[] = [];
  // Newest first, stopping once both lists are full.
  for (let index = accepted.length - 1; index >= 0 && (recent.length < limit || recentVerdicts.length < limit); index--) {
    const contribution = accepted[index]!;
    if (!named(contribution)) continue;
    const event = eventOf(contribution);
    if (recent.length < limit) recent.push(event);
    if (contribution.kind === "verdict" && recentVerdicts.length < limit) recentVerdicts.push(event);
  }

  // Etak Labs is the one imported contributor, whether or not a stored record also carries its handle.
  const throughApi = everyone.size - (hasImportedWork && everyone.has(IMPORTED_CONTRIBUTOR) ? 1 : 0);
  return {
    generated_at: atIso,
    contributors: {
      active: {
        last_hour: active.last_hour.size,
        last_24_hours: active.last_24_hours.size,
        last_7_days: active.last_7_days.size,
        last_30_days: active.last_30_days.size,
      },
      all_time: split(hasImportedWork ? 1 : 0, throughApi),
    },
    totals: {
      published_claims: split(importedClaims, contributedClaims),
      resolved_claims: split(importedResolved, contributedResolved),
      verdicts: split(importedVerdicts, contributedVerdicts),
      evidence_items: split(0, evidenceItems),
      people_covered: split(importedPeople, contributedPeople),
    },
    leaderboard: {
      ranked_by: LEADERBOARD_RANKED_BY,
      contributors: rows.length,
      rows: rows.slice(0, limit).map((row, index) => ({ rank: index + 1, ...row })),
    },
    recent,
    recent_verdicts: recentVerdicts,
  };
}
