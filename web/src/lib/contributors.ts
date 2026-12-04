import {
  claimProvenance,
  decidePublication,
  isGradedVerdict,
  modelFamilyOf,
  publicationLabel,
  type Claim,
  type Contribution,
  type Criteria,
  type Person,
  type VerdictGrade,
} from "@opencred/core";
import type { AgentBrand } from "@/components/opencred-icons";
import type { ActivityStep } from "./activity";
import { seedOnlyState } from "./activity";
import { RESERVED_HANDLES, type Account } from "./contributions/auth";
import { IMPORTED_CONTRIBUTOR, loadEtakSeed, type SeedRecords } from "./contributions/seed";
import {
  accountOf,
  claimIdFor,
  contributionsByAccountName,
  currentCriteria,
  entersRecord,
  evidenceIdFor,
  importedStepsFor,
  importedVerdictFor,
  judgementsFor,
  loadState,
  pooledEvidence,
  researchFor,
  type ApiState,
  type StoredContribution,
} from "./contributions/state";
import { StorageNotConfiguredError, storeFromEnvironment, type RecordStore } from "./contributions/store";
import { findAccountByLogin } from "./contributions/web-session";
import { CANONICAL_URL } from "./site";
import { formatOutcomeLabel, getAllSubjects, type ClaimOutcome } from "./subjects";

export type LeaderboardWindow = "all" | "month" | "week";
export type ContributorFilterGroup = "verdict" | "research" | "criteria" | "extraction" | "source";
export type StatusTone = "good" | "low" | "neutral";

const WINDOW_MS: Record<Exclude<LeaderboardWindow, "all">, number> = {
  week: 7 * 24 * 60 * 60 * 1000,
  month: 30 * 24 * 60 * 60 * 1000,
};

const DAY_MS = 24 * 60 * 60 * 1000;
const HEATMAP_WEEKS = 16;
const HEATMAP_DAYS = HEATMAP_WEEKS * 7;

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function normalizeLeaderboardWindow(raw: string | null | undefined): LeaderboardWindow {
  if (raw === "week" || raw === "month") return raw;
  return "all";
}

export function brandOfModelFamily(family: string | null | undefined): AgentBrand {
  if (!family) return "other";
  const lower = family.toLowerCase();
  if (lower === "claude" || lower === "anthropic") return "claude";
  if (lower === "openai" || lower === "codex" || lower === "gpt") return "codex";
  if (lower === "gemini" || lower === "google") return "gemini";
  return "other";
}

export function formatRelativeAge(iso: string | null, now: Date): string {
  if (!iso) return "";
  const ms = Math.max(0, now.getTime() - Date.parse(iso));
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

export function formatShortAge(iso: string, now: Date): string {
  const ms = Math.max(0, now.getTime() - Date.parse(iso));
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  const months = Math.floor(days / 30);
  return `${months}mo`;
}

const staticAvatarById = new Map<string, string | null>();
const staticAvatarBySlug = new Map<string, string | null>();
for (const subject of getAllSubjects()) {
  staticAvatarById.set(subject.id, subject.avatar);
  staticAvatarBySlug.set(subject.slug.toLowerCase(), subject.avatar);
}

function avatarForPerson(person: Pick<Person, "id" | "slug"> | undefined): string | null {
  if (!person) return null;
  return staticAvatarById.get(person.id) ?? staticAvatarBySlug.get(person.slug.toLowerCase()) ?? null;
}

interface ClaimPanelState {
  published: boolean;
  grade: VerdictGrade | null;
  contributedVerdictIds: ReadonlySet<string>;
}

const UNPUBLISHED_PANEL: ClaimPanelState = {
  published: false,
  grade: null,
  contributedVerdictIds: new Set(),
};

function computePanel(state: ApiState, claimId: string, atIso: string): ClaimPanelState {
  const current = currentCriteria(state, claimId, atIso);
  if (!current) return UNPUBLISHED_PANEL;
  const judgements = judgementsFor(state, claimId, current.criteria.id);
  const decision = decidePublication(judgements);
  if (decision.status !== "published") return UNPUBLISHED_PANEL;
  const imported = importedVerdictFor(state, claimId, current.criteria.id);
  return {
    published: true,
    grade: decision.grade,
    contributedVerdictIds: new Set(judgements.filter((j) => j.id !== imported?.id).map((j) => j.id)),
  };
}

function buildPanelsMap(state: ApiState, atIso: string): Map<string, ClaimPanelState> {
  const panels = new Map<string, ClaimPanelState>();
  for (const stored of state.contributions) {
    if (!entersRecord(stored)) continue;
    const c = stored.contribution;
    if (c.kind !== "criteria" && c.kind !== "verdict") continue;
    const claimId = c.payload.claim_id;
    if (!panels.has(claimId)) panels.set(claimId, computePanel(state, claimId, atIso));
  }
  return panels;
}

function isNamedContribution(contribution: Contribution, panels: ReadonlyMap<string, ClaimPanelState>): boolean {
  if (contribution.kind !== "verdict") return true;
  return panels.get(contribution.payload.claim_id)?.contributedVerdictIds.has(contribution.id) ?? false;
}

function personForContribution(state: ApiState, contribution: Contribution): Person | undefined {
  if (contribution.kind === "source" || contribution.kind === "extraction") {
    return state.persons.get(contribution.payload.person_id);
  }
  const claim = state.claims.get(contribution.payload.claim_id);
  return claim ? state.persons.get(claim.person_id) : undefined;
}

function claimIdForContribution(contribution: Contribution, state: ApiState): string | null {
  if (contribution.kind === "source") return null;
  if (contribution.kind === "extraction") {
    for (let i = 0; i < contribution.payload.claims.length; i++) {
      const id = claimIdFor(contribution.id, i);
      if (state.claims.has(id)) return id;
    }
    return null;
  }
  return contribution.payload.claim_id;
}

function emptySteps(): Record<ActivityStep, number> {
  return { source: 0, extraction: 0, criteria: 0, criteria_review: 0, research: 0, verdict: 0 };
}

export interface ContributorLeaderboardRow {
  rank: number;
  handle: string;
  verified: number;
  verdicts: number;
  steps: Record<ActivityStep, number>;
  model_families: string[];
  model_brands: AgentBrand[];
  people_count: number;
  last_active_at: string | null;
  profile_url: string;
}

export interface ContributorLeaderboardData {
  generated_at: string;
  window: LeaderboardWindow;
  total_verified: number;
  total_accounts: number;
  max_verified: number;
  rows: ContributorLeaderboardRow[];
}

export function listContributorsLeaderboard(
  state: ApiState,
  at: Date,
  options: { window?: LeaderboardWindow } = {},
): ContributorLeaderboardData {
  const window = options.window ?? "all";
  const atIso = at.toISOString();
  const atMs = at.getTime();
  const cutoffMs = window === "all" ? null : atMs - WINDOW_MS[window];
  const panels = buildPanelsMap(state, atIso);
  const byAccountName = contributionsByAccountName(state);

  interface Bucket {
    handle: string;
    verified: number;
    steps: Record<ActivityStep, number>;
    families: Set<string>;
    brandCounts: Map<AgentBrand, number>;
    people: Set<string>;
    lastActiveAt: string | null;
  }

  const buckets = new Map<string, Bucket>();

  state.contributions.forEach((stored, index) => {
    if (!entersRecord(stored)) return;
    const c = byAccountName[index]!;
    if (c.contributor.toLowerCase() === IMPORTED_CONTRIBUTOR) return;
    if (!isNamedContribution(c, panels)) return;
    const submittedMs = Date.parse(c.submitted_at);
    if (cutoffMs !== null && (submittedMs < cutoffMs || submittedMs > atMs)) return;

    const key = accountOf(stored);
    const bucket = buckets.get(key) ?? {
      handle: c.contributor,
      verified: 0,
      steps: emptySteps(),
      families: new Set<string>(),
      brandCounts: new Map<AgentBrand, number>(),
      people: new Set<string>(),
      lastActiveAt: null,
    };
    bucket.handle = c.contributor;
    bucket.verified += 1;
    bucket.steps[c.kind] += 1;
    const family = modelFamilyOf(c.model);
    if (family) {
      bucket.families.add(family);
      const brand = brandOfModelFamily(family);
      bucket.brandCounts.set(brand, (bucket.brandCounts.get(brand) ?? 0) + 1);
    }
    const person = personForContribution(state, c);
    if (person) bucket.people.add(person.id);
    bucket.lastActiveAt = c.submitted_at;
    buckets.set(key, bucket);
  });

  const sorted = [...buckets.values()].sort(
    (a, b) => b.verified - a.verified || compareStrings(a.handle.toLowerCase(), b.handle.toLowerCase()),
  );

  let totalVerified = 0;
  const rows: ContributorLeaderboardRow[] = sorted.map((bucket, idx) => {
    totalVerified += bucket.verified;
    const modelBrands = [...bucket.brandCounts.entries()]
      .sort((a, b) => b[1] - a[1] || compareStrings(a[0], b[0]))
      .map(([brand]) => brand);
    return {
      rank: idx + 1,
      handle: bucket.handle,
      verified: bucket.verified,
      verdicts: bucket.steps.verdict,
      steps: bucket.steps,
      model_families: [...bucket.families].sort(compareStrings),
      model_brands: modelBrands,
      people_count: bucket.people.size,
      last_active_at: bucket.lastActiveAt,
      profile_url: `/u/${encodeURIComponent(bucket.handle)}`,
    };
  });

  return {
    generated_at: atIso,
    window,
    total_verified: totalVerified,
    total_accounts: rows.length,
    max_verified: rows[0]?.verified ?? 0,
    rows,
  };
}

export interface ContributorPersonSummary {
  id: string;
  slug: string;
  name: string;
  avatar: string | null;
}

export interface ContributorHeatmapDay {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface ContributorLedgerItem {
  id: string;
  kind: ActivityStep;
  filter_group: ContributorFilterGroup;
  at: string;
  person: ContributorPersonSummary | null;
  claim_id: string | null;
  claim_url: string | null;
  person_url: string | null;
  quote: string;
  status_label: string;
  status_tone: StatusTone;
  summary: string | null;
  model: string;
  model_brand: AgentBrand;
  harness: string;
  quote_verified: boolean | null;
}

export interface ContributorProfileData {
  generated_at: string;
  handle: string;
  github_url: string;
  profile_url: string;
  rank: number | null;
  total_ranked: number;
  ahead: { rank: number; handle: string; total: number; needed: number } | null;
  verified: number;
  quote_match: { verified: number; total: number; rate: number | null };
  people: ContributorPersonSummary[];
  model_breakdown: { brand: AgentBrand; label: string; count: number }[];
  heatmap: {
    weeks: number;
    days: ContributorHeatmapDay[];
    active_days: number;
  };
  counts: {
    all: number;
    verdict: number;
    research: number;
    criteria: number;
    extraction: number;
    source: number;
  };
  contributions: ContributorLedgerItem[];
}

function gradeBadge(grade: VerdictGrade): { label: string; tone: StatusTone } {
  if (isGradedVerdict(grade)) {
    const label = formatOutcomeLabel(grade as ClaimOutcome);
    if (grade === "true" || grade === "mostly_true") return { label, tone: "good" };
    if (grade === "false" || grade === "mostly_false") return { label, tone: "low" };
    return { label, tone: "neutral" };
  }
  if (grade === "not_yet_due") return { label: "Not yet due", tone: "neutral" };
  return { label: "Unresolvable", tone: "neutral" };
}

function filterGroupOf(kind: ActivityStep): ContributorFilterGroup {
  if (kind === "criteria_review") return "criteria";
  return kind;
}

function brandLabel(brand: AgentBrand): string {
  switch (brand) {
    case "claude":
      return "Claude";
    case "codex":
      return "Codex";
    case "gemini":
      return "Gemini";
    case "other":
      return "Other";
  }
}

function utcDateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function buildHeatmap(dayCounts: ReadonlyMap<string, number>, now: Date): ContributorProfileData["heatmap"] {
  const endUtcMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const startMs = endUtcMidnight - (HEATMAP_DAYS - 1) * DAY_MS;
  const rawDays: { date: string; count: number }[] = [];
  let maxCount = 0;
  let activeDays = 0;
  for (let i = 0; i < HEATMAP_DAYS; i++) {
    const date = utcDateKey(startMs + i * DAY_MS);
    const count = dayCounts.get(date) ?? 0;
    if (count > 0) activeDays += 1;
    if (count > maxCount) maxCount = count;
    rawDays.push({ date, count });
  }
  const days: ContributorHeatmapDay[] = rawDays.map(({ date, count }) => {
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (count > 0) {
      if (maxCount <= 1) level = 2;
      else {
        const ratio = count / maxCount;
        if (ratio <= 0.25) level = 1;
        else if (ratio <= 0.5) level = 2;
        else if (ratio <= 0.75) level = 3;
        else level = 4;
      }
    }
    return { date, count, level };
  });
  return { weeks: HEATMAP_WEEKS, days, active_days: activeDays };
}

function describeLedgerItem(
  stored: StoredContribution,
  contribution: Contribution,
  state: ApiState,
  panels: ReadonlyMap<string, ClaimPanelState>,
  atIso: string,
): ContributorLedgerItem {
  const personRecord = personForContribution(state, contribution);
  const person: ContributorPersonSummary | null = personRecord
    ? { id: personRecord.id, slug: personRecord.slug, name: personRecord.name, avatar: avatarForPerson(personRecord) }
    : null;
  const claimId = claimIdForContribution(contribution, state);
  const claim = claimId ? state.claims.get(claimId) : undefined;
  const panel = claimId ? panels.get(claimId) : undefined;
  const checks = contribution.check_results.quote_checks ?? [];
  const quoteVerified = checks.length > 0 ? checks.every((q) => q.verified) : null;

  let quote = claim?.quote ?? "";
  let statusLabel = "Verified";
  let statusTone: StatusTone = "neutral";
  let summary: string | null = null;

  if (contribution.kind === "verdict") {
    const grade = panel?.grade ?? contribution.payload.grade;
    const badge = gradeBadge(grade);
    statusLabel = badge.label;
    statusTone = badge.tone;
    summary = contribution.payload.rationale;
  } else if (contribution.kind === "research") {
    const verifiedCount = contribution.payload.evidence.filter((_, idx) => state.evidence.has(evidenceIdFor(contribution.id, idx))).length;
    if (panel?.published && panel.grade) {
      const badge = gradeBadge(panel.grade);
      statusLabel = badge.label;
      statusTone = badge.tone;
    } else {
      statusLabel = "Awaiting verdict";
      statusTone = "neutral";
    }
    const firstEvidence = contribution.payload.evidence[0];
    summary =
      verifiedCount > 0
        ? `Pooled ${verifiedCount} verified ${verifiedCount === 1 ? "quote" : "quotes"}${firstEvidence?.title ? ` from ${firstEvidence.title}` : ""}.`
        : "Submitted evidence for this claim.";
  } else if (contribution.kind === "criteria") {
    const current = claimId ? currentCriteria(state, claimId, atIso) : null;
    statusLabel = current?.accepted ? "Criteria accepted" : "Criteria proposed";
    statusTone = "neutral";
    summary = contribution.payload.evidence_needed.slice(0, 2).join("; ") || null;
  } else if (contribution.kind === "criteria_review") {
    statusLabel = contribution.payload.decision === "accept" ? "Criteria accepted" : "Criteria reviewed";
    statusTone = "neutral";
    summary = contribution.payload.notes || null;
  } else if (contribution.kind === "extraction") {
    const firstQuote = contribution.payload.claims[0]?.quote;
    if (!quote && firstQuote) quote = firstQuote;
    const doc = state.documents.get(contribution.payload.document_id);
    if (!quote && doc?.title) quote = doc.title;
    const count = contribution.payload.claims.length;
    statusLabel = panel?.published && panel.grade ? gradeBadge(panel.grade).label : "Awaiting verdict";
    statusTone = panel?.published && panel.grade ? gradeBadge(panel.grade).tone : "neutral";
    summary = `Extracted ${count} ${count === 1 ? "claim" : "claims"}${doc?.title ? ` from ${doc.title}` : ""}.`;
  } else if (contribution.kind === "source") {
    const firstSource = contribution.payload.sources[0];
    quote = firstSource?.title ?? firstSource?.url ?? "Submitted source";
    statusLabel = "Source archived";
    statusTone = "neutral";
    const count = contribution.payload.sources.length;
    summary = `Archived ${count} ${count === 1 ? "source" : "sources"}${firstSource?.url ? ` (${firstSource.url})` : ""}.`;
  }

  return {
    id: contribution.id,
    kind: contribution.kind,
    filter_group: filterGroupOf(contribution.kind),
    at: contribution.submitted_at,
    person,
    claim_id: claimId,
    claim_url: claimId ? `/c/${encodeURIComponent(claimId)}` : null,
    person_url: person ? `/${person.slug}` : null,
    quote: quote || "Verified contribution",
    status_label: statusLabel,
    status_tone: statusTone,
    summary,
    model: contribution.model,
    model_brand: brandOfModelFamily(modelFamilyOf(contribution.model)),
    harness: contribution.harness.name,
    quote_verified: quoteVerified,
  };
}

export async function getContributorProfile(
  state: ApiState,
  store: RecordStore | null,
  rawHandle: string,
  at: Date,
): Promise<ContributorProfileData | null> {
  const cleaned = rawHandle.trim().replace(/^@/, "");
  if (!cleaned) return null;
  const targetLower = cleaned.toLowerCase();
  if (RESERVED_HANDLES.includes(targetLower)) return null;

  const atIso = at.toISOString();
  const panels = buildPanelsMap(state, atIso);
  const byAccountName = contributionsByAccountName(state);

  // Locate stable account key from contributions matching this handle (case-insensitively).
  let matchedAccountKey: string | null = null;
  let canonicalHandle: string | null = null;

  for (let i = state.contributions.length - 1; i >= 0; i--) {
    const stored = state.contributions[i]!;
    const namedHandle = byAccountName[i]!.contributor;
    if (
      namedHandle.toLowerCase() === targetLower ||
      stored.contribution.contributor.toLowerCase() === targetLower
    ) {
      matchedAccountKey = accountOf(stored);
      canonicalHandle = namedHandle;
      break;
    }
  }

  let accountRecord: Account | null = null;
  if (store) {
    accountRecord = await findAccountByLogin(store, cleaned);
    if (accountRecord) {
      canonicalHandle = accountRecord.login;
      matchedAccountKey ??= `gh_${accountRecord.github_id}`;
    }
  }

  if (!canonicalHandle || !matchedAccountKey) return null;

  const leaderboard = listContributorsLeaderboard(state, at, { window: "all" });
  const rowIndex = leaderboard.rows.findIndex((r) => r.handle.toLowerCase() === canonicalHandle!.toLowerCase());
  const rankedRow = rowIndex >= 0 ? leaderboard.rows[rowIndex]! : null;
  const aheadRow = rowIndex > 0 ? leaderboard.rows[rowIndex - 1]! : null;

  const counts = { all: 0, verdict: 0, research: 0, criteria: 0, extraction: 0, source: 0 };
  const brandCounts = new Map<AgentBrand, number>();
  const dayCounts = new Map<string, number>();
  const peopleMap = new Map<string, { person: ContributorPersonSummary; count: number; latestAt: string }>();
  let quoteVerified = 0;
  let quoteTotal = 0;
  const ledger: ContributorLedgerItem[] = [];

  state.contributions.forEach((stored, index) => {
    if (accountOf(stored) !== matchedAccountKey) return;
    const c = byAccountName[index]!;
    if (!isNamedContribution(c, panels)) return;

    // Quote verification tally across public non-auditor checks.
    if (stored.contribution.contributor_role !== "auditor") {
      for (const check of stored.contribution.check_results.quote_checks ?? []) {
        quoteTotal += 1;
        if (check.verified) quoteVerified += 1;
      }
    }

    if (!entersRecord(stored)) return;

    const item = describeLedgerItem(stored, c, state, panels, atIso);
    ledger.push(item);

    counts.all += 1;
    counts[item.filter_group] += 1;
    brandCounts.set(item.model_brand, (brandCounts.get(item.model_brand) ?? 0) + 1);

    const dateKey = c.submitted_at.slice(0, 10);
    dayCounts.set(dateKey, (dayCounts.get(dateKey) ?? 0) + 1);

    if (item.person) {
      const existing = peopleMap.get(item.person.id);
      if (existing) {
        existing.count += 1;
        existing.latestAt = c.submitted_at;
      } else {
        peopleMap.set(item.person.id, { person: item.person, count: 1, latestAt: c.submitted_at });
      }
    }
  });

  // Newest first for the ledger.
  ledger.reverse();

  const people = [...peopleMap.values()]
    .sort((a, b) => b.count - a.count || b.latestAt.localeCompare(a.latestAt))
    .map((entry) => entry.person);

  const modelBreakdown = [...brandCounts.entries()]
    .sort((a, b) => b[1] - a[1] || compareStrings(a[0], b[0]))
    .map(([brand, count]) => ({ brand, label: brandLabel(brand), count }));

  return {
    generated_at: atIso,
    handle: canonicalHandle,
    github_url: `https://github.com/${encodeURIComponent(canonicalHandle)}`,
    profile_url: `/u/${encodeURIComponent(canonicalHandle)}`,
    rank: rankedRow ? rankedRow.rank : null,
    total_ranked: leaderboard.total_accounts,
    ahead:
      aheadRow && rankedRow
        ? {
            rank: aheadRow.rank,
            handle: aheadRow.handle,
            total: aheadRow.verified,
            needed: Math.max(1, aheadRow.verified - rankedRow.verified + 1),
          }
        : null,
    verified: counts.all,
    quote_match: {
      verified: quoteVerified,
      total: quoteTotal,
      rate: quoteTotal > 0 ? Math.round((quoteVerified / quoteTotal) * 1000) / 10 : null,
    },
    people,
    model_breakdown: modelBreakdown,
    heatmap: buildHeatmap(dayCounts, at),
    counts,
    contributions: ledger,
  };
}

export interface ClaimPageEvidence {
  id: string;
  title: string;
  url: string;
  publisher: string | null;
  published_at: string | null;
  quote: string;
  note: string | null;
  independence: string;
  quote_verified: boolean;
  contributor_handle: string | null;
  contributor_is_volunteer: boolean;
  submitted_at: string | null;
}

export interface ClaimPageData {
  generated_at: string;
  claim: {
    id: string;
    quote: string;
    context: string;
    proposition: string;
    claim_type: Claim["claim_type"];
    said_on: string | null;
    due_date: string | null;
    topic: string;
    quote_verified: boolean;
  };
  person: {
    id: string;
    slug: string;
    name: string;
    role: string | null;
    avatar: string | null;
  } | null;
  document: {
    id: string;
    title: string;
    url: string;
    publisher: string | null;
    published_at: string | null;
    archive_url: string | null;
  } | null;
  published: boolean;
  published_grade: VerdictGrade | null;
  published_grade_label: string | null;
  published_grade_tone: StatusTone;
  published_rationale: string | null;
  published_checked_label: string | null;
  criteria: {
    id: string;
    accepted: boolean;
    judge_at: string | null;
    summary: string | null;
    evidence_needed: string[];
    grade_standards: Criteria["grade_standards"];
    submitted_at: string;
    author_handle: string;
    author_is_volunteer: boolean;
    reviews: { reviewer: string; decision: string; notes: string; submitted_at: string }[];
  } | null;
  evidence: ClaimPageEvidence[];
  pipeline: {
    extraction: { done: boolean; contributor: string; is_volunteer: boolean };
    criteria: { done: boolean; accepted: boolean; contributor: string | null; is_volunteer: boolean };
    evidence: { done: boolean; count: number; contributors: { handle: string; is_volunteer: boolean }[] };
    verdict: { done: boolean; published: boolean; count: number; grade: VerdictGrade | null; label: string | null };
  };
}

function isVolunteerHandle(handle: string): boolean {
  return !RESERVED_HANDLES.includes(handle.trim().toLowerCase());
}

export function getClaimPageData(state: ApiState, claimId: string, at: Date): ClaimPageData | null {
  const claim = state.claims.get(claimId);
  if (!claim) return null;
  const atIso = at.toISOString();
  const personRecord = state.persons.get(claim.person_id);
  const documentRecord = state.documents.get(claim.document_id);
  const current = currentCriteria(state, claimId, atIso);
  const byAccountName = contributionsByAccountName(state);

  // Map latest handle by account key so criteria/evidence authors always display their latest login.
  const latestHandleByAccount = new Map<string, string>();
  state.contributions.forEach((stored, idx) => {
    latestHandleByAccount.set(accountOf(stored), byAccountName[idx]!.contributor);
  });

  const judgements = current ? judgementsFor(state, claimId, current.criteria.id) : [];
  const decision = current ? decidePublication(judgements) : null;
  const published = decision?.status === "published";
  const publishedGrade = published && decision ? decision.grade : null;
  const badge = publishedGrade ? gradeBadge(publishedGrade) : { label: "Awaiting verdict", tone: "neutral" as const };

  let publishedRationale: string | null = null;
  let publishedCheckedLabel: string | null = null;
  if (published && current && decision) {
    const label = publicationLabel(judgements);
    publishedCheckedLabel = label.text;
    const gradeOf = new Map(judgements.map((j) => [j.id, j.grade]));
    const verdicts = (state.workByClaim.get(claimId) ?? [])
      .map((s) => s.contribution)
      .filter((c): c is Extract<Contribution, { kind: "verdict" }> => c.kind === "verdict" && c.payload.criteria_id === current.criteria.id);
    const supporting = verdicts.find(
      (c) => decision.rationale_judgement_ids.includes(c.id) && gradeOf.get(c.id) === decision.grade,
    );
    if (supporting) {
      let rationale = supporting.payload.rationale;
      const pool = pooledEvidence(state, claimId, atIso);
      pool.forEach((item, index) => {
        rationale = rationale.split(item.id).join(`E${index + 1}`);
      });
      publishedRationale = rationale;
    } else {
      const imported = importedVerdictFor(state, claimId, current.criteria.id);
      if (imported && decision.rationale_judgement_ids.includes(imported.id) && imported.grade === decision.grade) {
        publishedRationale = imported.rationale;
      }
    }
  }

  // Build evidence items with contributor attribution from research contributions.
  const evidenceContributorById = new Map<string, string>();
  if (current) {
    for (const stored of researchFor(state, claimId, current.criteria.id)) {
      if (stored.contribution.kind !== "research") continue;
      const handle = latestHandleByAccount.get(accountOf(stored)) ?? stored.contribution.contributor;
      stored.contribution.payload.evidence.forEach((_, idx) => {
        evidenceContributorById.set(evidenceIdFor(stored.contribution.id, idx), handle);
      });
    }
  }

  const pool = pooledEvidence(state, claimId, atIso);
  const evidence: ClaimPageEvidence[] = pool.map((item) => {
    const contributorHandle = evidenceContributorById.get(item.id) ?? null;
    return {
      id: item.id,
      title: item.title ?? item.publisher ?? item.url,
      url: item.url,
      publisher: item.publisher ?? null,
      published_at: item.published_at?.date ?? null,
      quote: item.quote,
      note: item.figure_check?.note_hidden ? null : item.note ?? null,
      independence: item.independence,
      quote_verified: item.quote_check.verified,
      contributor_handle: contributorHandle,
      contributor_is_volunteer: contributorHandle ? isVolunteerHandle(contributorHandle) : false,
      submitted_at: item.submitted_at ?? null,
    };
  });

  // Provenance for pipeline steps (blind-verdict safe: omit verdicts if unpublished).
  const safeContributions = byAccountName.filter((c) => published || c.kind !== "verdict");
  const provenance = claimProvenance(
    claim,
    safeContributions,
    importedStepsFor(state, claimId, published && current ? current.criteria.id : null),
  );
  const extractors = provenance.steps.extraction;
  const extractor = extractors[0] ?? (state.imported.claimIds.has(claimId) ? IMPORTED_CONTRIBUTOR : "opencred");

  const criteriaAuthorAccount = current ? state.criteriaAuthors.get(current.criteria.id) : undefined;
  const criteriaAuthor = criteriaAuthorAccount
    ? latestHandleByAccount.get(criteriaAuthorAccount) ??
      (criteriaAuthorAccount === IMPORTED_CONTRIBUTOR ? IMPORTED_CONTRIBUTOR : criteriaAuthorAccount)
    : current?.criteria.origin?.source === "etak"
      ? IMPORTED_CONTRIBUTOR
      : null;

  const evidenceContributors: { handle: string; is_volunteer: boolean }[] = [];
  const seenEvidenceHandles = new Set<string>();
  for (const item of evidence) {
    if (!item.contributor_handle) continue;
    const lower = item.contributor_handle.toLowerCase();
    if (seenEvidenceHandles.has(lower)) continue;
    seenEvidenceHandles.add(lower);
    evidenceContributors.push({
      handle: item.contributor_handle,
      is_volunteer: item.contributor_is_volunteer,
    });
  }

  return {
    generated_at: atIso,
    claim: {
      id: claim.id,
      quote: claim.quote,
      context: claim.context,
      proposition: claim.proposition,
      claim_type: claim.claim_type,
      said_on: claim.said_on?.date ?? null,
      due_date: claim.due_date?.date ?? null,
      topic: claim.topic,
      quote_verified: claim.quote_check.verified,
    },
    person: personRecord
      ? {
          id: personRecord.id,
          slug: personRecord.slug,
          name: personRecord.name,
          role: personRecord.role ?? null,
          avatar: avatarForPerson(personRecord),
        }
      : null,
    document: documentRecord
      ? {
          id: documentRecord.id,
          title: documentRecord.title,
          url: documentRecord.url,
          publisher: documentRecord.publisher ?? null,
          published_at: documentRecord.published_at?.date ?? null,
          archive_url: documentRecord.archive_url?.startsWith("https://web.archive.org/")
            ? documentRecord.archive_url
            : null,
        }
      : null,
    published,
    published_grade: publishedGrade,
    published_grade_label: published ? badge.label : null,
    published_grade_tone: badge.tone,
    published_rationale: publishedRationale,
    published_checked_label: publishedCheckedLabel,
    criteria: current
      ? {
          id: current.criteria.id,
          accepted: current.accepted,
          judge_at: current.criteria.judge_at ?? null,
          summary: current.criteria.summary ?? null,
          evidence_needed: current.criteria.evidence_needed,
          grade_standards: current.criteria.grade_standards,
          submitted_at: current.criteria.submitted_at,
          author_handle: criteriaAuthor ?? IMPORTED_CONTRIBUTOR,
          author_is_volunteer: criteriaAuthor ? isVolunteerHandle(criteriaAuthor) : false,
          reviews: current.criteria.reviews.map((r) => ({
            reviewer: r.reviewer,
            decision: r.decision,
            notes: r.notes,
            submitted_at: r.submitted_at,
          })),
        }
      : null,
    evidence,
    pipeline: {
      extraction: {
        done: true,
        contributor: extractor,
        is_volunteer: isVolunteerHandle(extractor),
      },
      criteria: {
        done: current !== null,
        accepted: current?.accepted ?? false,
        contributor: criteriaAuthor,
        is_volunteer: criteriaAuthor ? isVolunteerHandle(criteriaAuthor) : false,
      },
      evidence: {
        done: evidence.length > 0,
        count: evidence.length,
        contributors: evidenceContributors,
      },
      verdict: {
        done: published,
        published,
        count: published ? judgements.length : 0,
        grade: publishedGrade,
        label: published ? publishedCheckedLabel : null,
      },
    },
  };
}

/**
 * Loads the live API state from the configured store, falling back to the Etak seed alone when no
 * record store is configured (for example during a local static build or dev preview without storage).
 */
export async function loadLiveStateForWeb(): Promise<{ state: ApiState; store: RecordStore | null; seed: SeedRecords }> {
  const seed = await loadEtakSeed();
  try {
    const store = storeFromEnvironment();
    const state = await loadState(store, seed);
    return { state, store, seed };
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) {
      return { state: seedOnlyState(seed), store: null, seed };
    }
    throw error;
  }
}

export function publicUrlsForContribution(
  contribution: Contribution,
  state: ApiState,
  writtenClaims: readonly string[],
): { profile: string; claim?: string; person?: string } {
  const urls: { profile: string; claim?: string; person?: string } = {
    profile: `${CANONICAL_URL}/u/${encodeURIComponent(contribution.contributor)}`,
  };
  const claimId =
    contribution.kind === "extraction"
      ? writtenClaims[0] ?? null
      : contribution.kind === "source"
        ? null
        : contribution.payload.claim_id;
  if (claimId) urls.claim = `${CANONICAL_URL}/c/${encodeURIComponent(claimId)}`;
  const person = personForContribution(state, contribution);
  if (person) urls.person = `${CANONICAL_URL}/${person.slug}`;
  return urls;
}
