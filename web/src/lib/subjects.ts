import rawSubjects from "@/data/subjects.json";

export type SubjectGroup = "ai" | "tech" | "commentators" | "finance" | "orgs";
export type SubScoreKey = "factual" | "prediction" | "promise" | "guidance";
export type ClaimType = "prediction" | "promise" | "factual";
export type ClaimOutcome =
  | "true"
  | "mostly_true"
  | "mixed"
  | "mostly_false"
  | "false";
export type StatusTone = "high" | "mid" | "low";
export type ConfidenceLevel = "high" | "medium" | "low";

export function normalizeConfidence(value?: string | null): ConfidenceLevel {
  const lowered = value?.trim().toLowerCase();
  if (lowered === "low") return "low";
  if (lowered === "medium") return "medium";
  return "high";
}

export function formatConfidenceLabel(level: ConfidenceLevel): string {
  switch (level) {
    case "low":
      return "Low confidence";
    case "medium":
      return "Medium confidence";
    case "high":
      return "High confidence";
  }
}

export function formatRange(interval: [number, number]): string {
  const low = Math.round(interval[0]);
  const high = Math.round(interval[1]);
  return `${low} to ${high}`;
}

export interface EvidenceItem {
  title: string;
  url: string;
  published: string | null;
}

/** How a claim was checked: its verdicts, the model families behind them, and whether one contributor did every step. */
export interface ClaimChecked {
  verdicts: number;
  model_families: string[];
  one_contributor_did_every_step: boolean;
  /** contributions: published through the contribution API; etak_import: imported from Etak Labs' pipeline. */
  source: "contributions" | "etak_import";
  /** The label in words. */
  text: string;
  /**
   * False on a claim added by contributors that is shown and not yet counted towards the person's
   * scores, because fewer than two different accounts have judged it; absent on every claim that counts.
   */
  counted_in_scores?: false;
}

export interface Claim {
  id: string;
  type: ClaimType;
  outcome: ClaimOutcome;
  quote: string;
  proposition: string;
  said_on: string | null;
  source_title: string;
  source_url: string;
  /** Public Wayback Machine snapshot of the source. An optional extra: absent when there is none. */
  source_archive_url?: string;
  rationale: string;
  resolution_criteria: string;
  judges_disagree: boolean;
  disagreement_note: string | null;
  quote_verified: boolean;
  evidence: EvidenceItem[];
  /** Present on every claim served by the API and person pages; absent only in the static import file. */
  checked?: ClaimChecked;
  /** When the claim's latest verdict was submitted; null or absent for imported claims. */
  published_at?: string | null;
}

export interface SubScore {
  score: number;
  interval_80: [number, number];
  n_resolved: number;
  confidence: string;
}

export interface CountSummary {
  min: number;
  median: number;
  max: number;
}

/** A score as a range: midpoint, 80% range, confidence level and what it rests on (scoreRanges in @opencred/core). */
export interface ScoreRange {
  midpoint: number;
  range: [number, number];
  confidence: ConfidenceLevel;
  inputs: {
    n_resolved: number;
    weighted_claims: number;
    verdicts_per_claim: CountSummary | null;
    model_families: { distinct: string[]; per_claim: CountSummary | null };
    spot_checks_passed: number;
  };
}

export type ScoreRanges = { overall: ScoreRange } & Partial<Record<SubScoreKey, ScoreRange>>;

export interface Subject {
  id: string;
  slug: string;
  name: string;
  kind: string;
  role: string;
  group: SubjectGroup;
  description: string;
  avatar: string | null;
  x_handle: string | null;
  linkedin_slug: string | null;
  bluesky_handle?: string | null;
  score: number;
  interval_80: [number, number];
  confidence: string;
  n_resolved: number;
  n_total_claims: number;
  sub_scores: Partial<Record<SubScoreKey, SubScore>>;
  score_ranges: ScoreRanges;
  /** True when the person has fewer than five resolved claims, so no score is shown. */
  insufficient_record?: boolean;
  report_id: string;
  generated_at: string;
  etak_url: string;
  claims: Claim[];
}

export interface SlimSubject {
  id: string;
  slug: string;
  name: string;
  role: string;
  group: SubjectGroup;
  avatar: string | null;
  x_handle: string | null;
  bluesky_handle?: string | null;
  score: number;
  interval_80: [number, number];
  confidence: string;
  n_resolved: number;
  sub_scores: Partial<Record<SubScoreKey, SubScore>>;
  score_ranges: ScoreRanges;
  insufficient_record?: boolean;
}

const subjects = (rawSubjects as unknown as Subject[])
  .slice()
  .sort((a, b) => b.score - a.score);

const bySlug = new Map<string, Subject>();
const byHandle = new Map<string, Subject>();

for (const subject of subjects) {
  bySlug.set(subject.slug.toLowerCase(), subject);
  if (subject.x_handle) {
    byHandle.set(subject.x_handle.toLowerCase(), subject);
  }
  if (subject.linkedin_slug) {
    byHandle.set(subject.linkedin_slug.toLowerCase(), subject);
  }
  if (subject.bluesky_handle) {
    byHandle.set(subject.bluesky_handle.toLowerCase(), subject);
  }
}

export function getAllSubjects(): Subject[] {
  return subjects;
}

export function getSlimSubjects(): SlimSubject[] {
  return subjects.map((s) => ({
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

export function getSubjectBySlug(slug: string): Subject | undefined {
  return bySlug.get(slug.toLowerCase());
}

/**
 * First path segments that belong to the site itself, so they can never be a person's address:
 * every page, route and metadata file directly under web/src/app, the files in web/public, and a few
 * names kept back for later. A test (web/tests/site-pages.test.ts) fails when a route is added
 * without its name here, or when an imported person's slug or handle matches one. Keep this the only
 * such list: person pages, the sitemap and the index all read it.
 */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  // Pages.
  "about",
  "c",
  "contributors",
  "corrections",
  "measurement",
  "privacy",
  "terms",
  "u",
  // Routes and metadata files.
  "api",
  "run.txt",
  "join.txt",
  "llms.txt",
  "robots.txt",
  "sitemap.xml",
  "manifest.webmanifest",
  "favicon.ico",
  "icon.svg",
  "apple-icon.png",
  "opengraph-image",
  "twitter-image",
  // Next.js internals and files served from web/public.
  "_next",
  "_not-found",
  "avatars",
  "footer-dithered-sky.webp",
  "icon-192.png",
  "icon-512.png",
  // Kept back for pages the site may add.
  "404",
  "500",
  "admin",
  "blog",
  "claims",
  "contribute",
  "docs",
  "extension",
  "index",
  "login",
  "method",
  "people",
  "search",
  "settings",
  "static",
]);

/** The name a person page address asks for: decoded, trimmed, without a leading @, lower case. Null when the address is malformed or empty. */
export function cleanSubjectParam(rawParam: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawParam);
  } catch {
    return null;
  }
  return decoded.trim().replace(/^@/, "").toLowerCase() || null;
}

/** A slug is at most 128 characters (Slug in packages/core/schemas/common.schema.json); a Bluesky handle is a domain name, at most 253. */
const MAX_SUBJECT_PARAM_LENGTH = 253;

/**
 * True when a cleaned address (see cleanSubjectParam) has the shape of a slug or of a handle that a
 * person can be found by: letters, digits, hyphens, underscores (X handles), dots (a Bluesky
 * handle is a domain name) and slashes (a LinkedIn organisation is "company/name"), starting with a
 * letter, digit or underscore. Letters in any script pass, because a LinkedIn address can hold
 * them. Anything else, such as an address with spaces or other punctuation, names nobody, and the
 * person page answers "not found" for it without reading the contribution store.
 */
export function isSubjectParamShape(cleaned: string): boolean {
  return cleaned.length <= MAX_SUBJECT_PARAM_LENGTH && /^[\p{L}\p{N}_][\p{L}\p{N}._/-]*$/u.test(cleaned);
}

/** True when a slug or handle names one of the site's own routes and so cannot be a person's address. */
export function isReservedSlug(rawParam: string): boolean {
  const cleaned = cleanSubjectParam(rawParam);
  return cleaned !== null && RESERVED_SLUGS.has(cleaned);
}

export function resolveSubjectParam(
  rawParam: string
): { subject: Subject; isAlias: boolean } | null {
  const cleaned = cleanSubjectParam(rawParam);
  if (!cleaned) return null;

  const exact = bySlug.get(cleaned);
  if (exact) {
    return { subject: exact, isAlias: rawParam !== exact.slug };
  }

  const aliased = byHandle.get(cleaned);
  if (aliased) {
    return { subject: aliased, isAlias: true };
  }

  return null;
}

export function getScoreTone(score: number): StatusTone {
  if (score >= 75) return "high";
  if (score >= 65) return "mid";
  return "low";
}

export function getOutcomeTone(outcome: ClaimOutcome): StatusTone {
  if (outcome === "true" || outcome === "mostly_true") return "high";
  if (outcome === "mixed") return "mid";
  return "low";
}

export const TONE_HEX: Record<StatusTone, string> = {
  high: "#34D399",
  mid: "#E4E4E7",
  low: "#F59E0B",
};

export const TONE_TEXT_CLASS: Record<StatusTone, string> = {
  high: "text-[#34D399]",
  mid: "text-[#E4E4E7]",
  low: "text-[#F59E0B]",
};

export const TONE_BG_CLASS: Record<StatusTone, string> = {
  high: "bg-[#34D399]",
  mid: "bg-[#E4E4E7]",
  low: "bg-[#F59E0B]",
};

export function formatScore(score: number): string {
  return score.toFixed(1);
}

/** The label for a claim's outcome, as every surface words it (person pages, link previews, the extension). */
export function formatOutcomeLabel(outcome: ClaimOutcome): string {
  switch (outcome) {
    case "true":
      return "Resolved true";
    case "mostly_true":
      return "Mostly true";
    case "mixed":
      return "Mixed";
    case "mostly_false":
      return "Mostly false";
    case "false":
      return "Resolved false";
  }
}

export function formatClaimType(type: ClaimType): string {
  switch (type) {
    case "prediction":
      return "Prediction";
    case "promise":
      return "Promise";
    case "factual":
      return "Factual";
  }
}

export function formatYear(saidOn: string | null): string {
  if (!saidOn) return "";
  const match = saidOn.match(/\d{4}/);
  return match ? match[0] : saidOn;
}

export function formatSourceDomain(url: string | null | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function formatShortDate(dateStr: string | null): string {
  if (!dateStr) return "";
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const fullMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (fullMatch) {
    const year = Number(fullMatch[1]);
    const month = months[Number(fullMatch[2]) - 1];
    const day = Number(fullMatch[3]);
    return month ? `${month} ${day}, ${year}` : dateStr;
  }
  const monthMatch = dateStr.match(/^(\d{4})-(\d{2})$/);
  if (monthMatch) {
    const year = Number(monthMatch[1]);
    const month = months[Number(monthMatch[2]) - 1];
    return month ? `${month} ${year}` : dateStr;
  }
  return dateStr;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export const SUB_SCORE_ORDER: { key: SubScoreKey; label: string }[] = [
  { key: "factual", label: "Factual" },
  { key: "prediction", label: "Predictions" },
  { key: "promise", label: "Promises" },
  { key: "guidance", label: "Guidance" },
];

export function getOrderedSubScores(
  subScores: Partial<Record<SubScoreKey, SubScore>>,
  options?: { excludeLowConfidence?: boolean }
): { key: SubScoreKey; label: string; data: SubScore }[] {
  const result: { key: SubScoreKey; label: string; data: SubScore }[] = [];
  for (const item of SUB_SCORE_ORDER) {
    const data = subScores[item.key];
    if (data) {
      if (
        options?.excludeLowConfidence &&
        normalizeConfidence(data.confidence) === "low"
      ) {
        continue;
      }
      result.push({ key: item.key, label: item.label, data });
    }
  }
  return result;
}
