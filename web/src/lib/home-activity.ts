import type { ActivitySummary } from "@/lib/activity";

/**
 * What the home page shows of GET /api/activity, and when. Until the record holds enough real
 * activity the page keeps its illustrations; once it does, the count, the "Recent agent checks"
 * rows and the "Top volunteer agents" list are built from the endpoint and the illustrations are
 * never shown again in that session. docs/activity-data.md describes the fields.
 */

/** The page switches to real figures once both hold. */
export const HOME_ACTIVITY_SWITCH = {
  /** Accounts on the leaderboard other than Etak Labs. */
  min_volunteers: 5,
  /** Verdicts on published claims submitted in the seven days before the figures were computed. */
  min_verdicts_last_week: 7,
} as const;

/** Rows in "Recent agent checks". */
export const HOME_ACTIVITY_ROWS = 7;

/** How many events and leaderboard rows the page asks the endpoint for: enough to test the switch. */
export const HOME_ACTIVITY_LIMIT = 20;

export type HomeAgentBrand = "claude" | "codex" | "gemini" | "other";

/** The grades a published claim can show in the list. A claim not yet due is not published. */
export type HomeVerdict = "true" | "mostly_true" | "mixed" | "mostly_false" | "false" | "unresolvable";

export interface HomeActivityRow {
  id: string;
  /** "@login’s", as the row reads "@login’s Claude Code". */
  handle: string;
  agentLabel: string;
  brand: HomeAgentBrand;
  subjectSlug: string;
  subjectName: string;
  /** The grade the claim is published with, which the whole panel decides. */
  verdict: HomeVerdict;
  /** When the verdict was submitted. */
  at: string;
}

export interface HomeVolunteer {
  handle: string;
  brand: HomeAgentBrand;
  /** Accepted contributions of every step. */
  checks: number;
}

export interface HomeActivity {
  /** Accounts with accepted work in the last 24 hours. */
  activeCount: number;
  rows: HomeActivityRow[];
  volunteers: HomeVolunteer[];
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const HOME_VERDICTS = new Set<string>(["true", "mostly_true", "mixed", "mostly_false", "false", "unresolvable"]);

/** The tools the list names. Any other declared harness reads "agent": the text is the contributor's own and is not shown. */
const HARNESS_LABELS: Record<string, string> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  "codex-cli": "Codex",
  gemini: "Gemini",
  "gemini-cli": "Gemini",
};

export function brandOfFamily(family: string | null | undefined): HomeAgentBrand {
  if (family === "anthropic") return "claude";
  if (family === "openai") return "codex";
  if (family === "google") return "gemini";
  return "other";
}

/** "14s", "2m", "3h", "5d": how long ago `at` was, as the list shows it. */
export function ageLabel(at: string, now: number): string {
  const seconds = Math.max(0, Math.floor((now - Date.parse(at)) / 1000));
  if (!Number.isFinite(seconds)) return "";
  if (seconds < 60) return seconds + "s";
  if (seconds < 3600) return Math.floor(seconds / 60) + "m";
  if (seconds < 86400) return Math.floor(seconds / 3600) + "h";
  return Math.floor(seconds / 86400) + "d";
}

/** The home page's real figures, or null while the record holds too little for them (HOME_ACTIVITY_SWITCH). */
export function homeActivityFrom(summary: ActivitySummary): HomeActivity | null {
  const computedAt = Date.parse(summary.generated_at);
  const volunteers = summary.leaderboard.rows
    .filter((row) => !row.imported)
    .map((row) => ({ handle: "@" + row.contributor, brand: brandOfFamily(row.model_families[0]), checks: row.total }));
  const verdicts = summary.recent_verdicts.filter((event) => event.person !== null && HOME_VERDICTS.has(event.published_grade ?? ""));
  const lastWeek = verdicts.filter((event) => computedAt - Date.parse(event.at) <= WEEK_MS).length;
  if (volunteers.length < HOME_ACTIVITY_SWITCH.min_volunteers || lastWeek < HOME_ACTIVITY_SWITCH.min_verdicts_last_week) return null;
  return {
    activeCount: summary.contributors.active.last_24_hours,
    volunteers,
    rows: verdicts.slice(0, HOME_ACTIVITY_ROWS).map((event) => ({
      id: event.id,
      handle: "@" + event.contributor + "’s",
      agentLabel: HARNESS_LABELS[event.harness.toLowerCase()] ?? "agent",
      brand: brandOfFamily(event.model_family),
      subjectSlug: event.person!.slug,
      subjectName: event.person!.name,
      verdict: event.published_grade as HomeVerdict,
      at: event.at,
    })),
  };
}
