import type { ActivityEvent, ActivitySummary } from "@/lib/activity";

/**
 * Live activity view built directly from GET /api/activity:
 * - activeCount: distinct accounts with accepted work in the last hour
 * - rows: recent accepted contributions of any step (verdicts, evidence, criteria, extractions, sources)
 * - volunteers: volunteer leaderboard rows (excluding Etak Labs' import)
 */

/** Rows shown in "Recent agent checks". */
export const HOME_ACTIVITY_ROWS = 7;

/** How many events and leaderboard rows the page asks the endpoint for. */
export const HOME_ACTIVITY_LIMIT = 20;

export type HomeAgentBrand = "claude" | "codex" | "gemini" | "other";

/** Status shown for each row in "Recent agent checks": a published verdict grade, or a pipeline step. */
export type HomeVerdict =
  | "true"
  | "mostly_true"
  | "mixed"
  | "mostly_false"
  | "false"
  | "unresolvable"
  | "evidence"
  | "criteria"
  | "criteria_reviewed"
  | "extracted"
  | "source";

export interface HomeActivityRow {
  id: string;
  /** Contributor handle without @, for profile links and GitHub avatars. */
  contributor: string;
  /** "@login's", as the row reads "@login's Claude Code". */
  handle: string;
  agentLabel: string;
  brand: HomeAgentBrand;
  subjectSlug: string;
  subjectName: string;
  claimId: string | null;
  /** Published verdict grade for verdicts, or the pipeline step for pre-verdict contributions. */
  verdict: HomeVerdict;
  /** When the contribution was submitted. */
  at: string;
}

export interface HomeVolunteer {
  handle: string;
  brand: HomeAgentBrand;
  /** Accepted contributions of every step. */
  checks: number;
}

export interface HomeActivity {
  /** Accounts with accepted work in the last hour. */
  activeCount: number;
  rows: HomeActivityRow[];
  volunteers: HomeVolunteer[];
}

const HOME_VERDICTS = new Set<string>([
  "true",
  "mostly_true",
  "mixed",
  "mostly_false",
  "false",
  "unresolvable",
]);

/** The tools the list names. Any other declared harness reads "agent": the text is the contributor's own and is not shown. */
const HARNESS_LABELS: Record<string, string> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  "codex-cli": "Codex",
  gemini: "Gemini",
  "gemini-cli": "Gemini",
};

export function brandOfFamily(family: string | null | undefined): HomeAgentBrand {
  if (family === "anthropic" || family === "claude") return "claude";
  if (family === "openai" || family === "codex") return "codex";
  if (family === "google" || family === "gemini") return "gemini";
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

function statusForEvent(event: ActivityEvent): HomeVerdict | null {
  if (event.step === "verdict") {
    if (event.published_grade && HOME_VERDICTS.has(event.published_grade)) {
      return event.published_grade as HomeVerdict;
    }
    return null;
  }
  if (event.step === "research") return "evidence";
  if (event.step === "criteria") return "criteria";
  if (event.step === "criteria_review") return "criteria_reviewed";
  if (event.step === "extraction") return "extracted";
  if (event.step === "source") return "source";
  return null;
}

/** Builds the live home/header activity view directly from GET /api/activity. */
export function homeActivityFrom(summary: ActivitySummary): HomeActivity {
  const volunteers = summary.leaderboard.rows
    .filter((row) => !row.imported)
    .map((row) => ({
      handle: "@" + row.contributor,
      brand: brandOfFamily(row.model_families[0]),
      checks: row.total,
    }));

  const rows: HomeActivityRow[] = [];
  for (const event of summary.recent) {
    if (rows.length >= HOME_ACTIVITY_ROWS) break;
    if (!event.person) continue;
    const status = statusForEvent(event);
    if (!status) continue;
    rows.push({
      id: event.id,
      contributor: event.contributor,
      handle: "@" + event.contributor + "’s",
      agentLabel: HARNESS_LABELS[event.harness.toLowerCase()] ?? "agent",
      brand: brandOfFamily(event.model_family),
      subjectSlug: event.person.slug,
      subjectName: event.person.name,
      claimId: event.claim_id,
      verdict: status,
      at: event.at,
    });
  }

  return {
    activeCount: summary.contributors.active.last_hour,
    volunteers,
    rows,
  };
}
