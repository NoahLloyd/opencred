import type { Claim, Criteria, VerdictGrade } from "@opencred/core";
import type { AgentBrand } from "@/components/opencred-icons";
import type { ActivityStep } from "./activity";

export type LeaderboardWindow = "day" | "week" | "month" | "all";
export type ContributorFilterGroup = "verdict" | "research" | "criteria" | "extraction" | "source";
export type StatusTone = "good" | "low" | "neutral";

export function normalizeLeaderboardWindow(raw: string | null | undefined): LeaderboardWindow {
  if (raw === "all" || raw === "month" || raw === "week" || raw === "day") return raw;
  return "day";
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

/**
 * Etak Labs' imported dataset, shown beside the all-time leaderboard but not ranked in it: its work
 * reached the record through an import, not an account's agent, and has no submission times.
 */
export interface ContributorImportRow {
  handle: string;
  name: string;
  /** Imported extractions, criteria and verdicts that sit on published panels (the activity summary's count). */
  verified: number;
  verdicts: number;
  steps: Record<ActivityStep, number>;
  claims_extracted: number;
  people_count: number;
  /** Where the row links: the dataset the records were imported from. */
  url: string;
}

export interface ContributorLeaderboardData {
  generated_at: string;
  window: LeaderboardWindow;
  /** Etak Labs' imported dataset, on the all-time window only. Not counted in the totals or ranks. */
  imported?: ContributorImportRow | null;
  total_verified: number;
  total_accounts: number;
  active_accounts: number;
  max_verified: number;
  rows: ContributorLeaderboardRow[];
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
