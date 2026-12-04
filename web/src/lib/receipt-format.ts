import type { Claim, ClaimOutcome, ClaimType } from "@/lib/subjects";

/**
 * Wording and parsing for a claim receipt on the person page. These mirror the extension's Deep View
 * helpers (extension/src/lib/format.ts and score.ts) so a record reads the same on opencred.ai and
 * in the extension.
 */

const SHORT_MONTHS = [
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
] as const;

export type RationalePart =
  | { kind: "text"; text: string }
  | { kind: "cite"; nums: number[] };

export type SourceKind = "x" | "bluesky" | "linkedin" | "web";

export function safeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

export function extractYear(raw: string | null | undefined): string {
  if (!raw) return "";
  const match = raw.match(/\b(\d{4})\b/);
  return match?.[1] ?? "";
}

/** "Dec 31, 2024", "Dec 2024" or "2024", depending on how precise the date is. */
export function formatDateHuman(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  const ymd = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) {
    const month = SHORT_MONTHS[Number(ymd[2]) - 1];
    const day = Number(ymd[3]);
    if (month && day >= 1 && day <= 31) return `${month} ${day}, ${ymd[1]}`;
  }
  const ym = trimmed.match(/^(\d{4})-(\d{2})$/);
  if (ym) {
    const month = SHORT_MONTHS[Number(ym[2]) - 1];
    if (month) return `${month} ${ym[1]}`;
  }
  return extractYear(trimmed) || trimmed;
}

/** "Jun 2024", for source rows. */
export function formatDateMonthYear(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  const ym = trimmed.match(/^(\d{4})-(\d{2})/);
  if (ym) {
    const month = SHORT_MONTHS[Number(ym[2]) - 1];
    if (month) return `${month} ${ym[1]}`;
  }
  return extractYear(trimmed);
}

export function detectSourceKind(sourceUrl: string | null | undefined): SourceKind {
  const safe = safeHttpUrl(sourceUrl);
  if (!safe) return "web";
  try {
    const host = new URL(safe).hostname.toLowerCase().replace(/^www\./, "");
    if (host === "x.com" || host === "twitter.com" || host === "mobile.twitter.com") return "x";
    if (host === "bsky.app") return "bluesky";
    if (host === "linkedin.com" || host.endsWith(".linkedin.com")) return "linkedin";
  } catch {
    return "web";
  }
  return "web";
}

export function hostLabel(rawUrl: string | null | undefined): string {
  const safe = safeHttpUrl(rawUrl);
  if (!safe) return "";
  try {
    return new URL(safe).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function claimTypeLabel(type: ClaimType | string | null | undefined): string {
  switch ((type ?? "").toLowerCase()) {
    case "factual":
      return "Factual";
    case "promise":
      return "Promise";
    case "prediction":
      return "Prediction";
    case "guidance":
      return "Guidance";
    default:
      return "Claim";
  }
}

/** The words a claim is listed under: its quote, or what it states when there is no quote. */
export function claimLabel(claim: Pick<Claim, "quote" | "proposition">): string {
  const raw = (claim.quote || claim.proposition || "").replace(/\s+/g, " ").trim();
  return raw.replace(/^[“”"']+|[“”"']+$/g, "");
}

/**
 * Splits a rationale into prose and its evidence references, `(E1)` or `(E2, E3)`, so the receipt can
 * show plain prose with clickable source numbers.
 */
export function parseRationaleParts(rationale: string | null | undefined): RationalePart[] {
  if (!rationale || typeof rationale !== "string") return [];
  const normalized = rationale.replace(/\s+/g, " ").trim();
  if (!normalized) return [];

  const parts: RationalePart[] = [];
  const re = /\s*\((E\d+(?:\s*,\s*E\d+)*)\)/g;
  let lastIndex = 0;
  for (const match of normalized.matchAll(re)) {
    const start = match.index ?? 0;
    if (start > lastIndex) parts.push({ kind: "text", text: normalized.slice(lastIndex, start) });
    const nums: number[] = [];
    for (const numMatch of (match[1] ?? "").matchAll(/E(\d+)/g)) {
      const num = Number(numMatch[1]);
      if (Number.isFinite(num) && num > 0 && !nums.includes(num)) nums.push(num);
    }
    if (nums.length > 0) parts.push({ kind: "cite", nums });
    lastIndex = start + match[0].length;
  }
  if (lastIndex < normalized.length) parts.push({ kind: "text", text: normalized.slice(lastIndex) });
  return parts;
}

/**
 * What the record says about agreement on a claim, in a few words. Agreement is stated only when the
 * claim has two or more verdicts and the record says they did not disagree; a claim with one verdict
 * has nothing to agree with, so only the count is given.
 */
export function judgesLabel(claim: Pick<Claim, "judges_disagree" | "checked">): string {
  if (claim.judges_disagree === true) return "Judges disagreed";
  const verdicts = claim.checked?.verdicts;
  if (typeof verdicts !== "number" || !Number.isFinite(verdicts) || verdicts < 1) return "";
  const count = Math.round(verdicts);
  if (count < 2) return "1 verdict";
  return claim.judges_disagree === false ? `${count} verdicts agreed` : `${count} verdicts`;
}

export const RECEIPT_COLORS = {
  good: "#18794E",
  low: "#B45309",
  lowMark: "#C87D28",
  neutral: "#737373",
  faint: "#A3A3A3",
} as const;

/** The outcome in words, and the color of its dot in the claim list. */
export function outcomeMeta(outcome: ClaimOutcome | string): { label: string; dot: string } {
  switch ((outcome ?? "").toLowerCase()) {
    case "true":
      return { label: "Resolved true", dot: RECEIPT_COLORS.good };
    case "mostly_true":
      return { label: "Mostly true", dot: RECEIPT_COLORS.good };
    case "mixed":
      return { label: "Mixed", dot: RECEIPT_COLORS.faint };
    case "mostly_false":
      return { label: "Mostly false", dot: RECEIPT_COLORS.low };
    case "false":
      return { label: "Resolved false", dot: RECEIPT_COLORS.low };
    case "unresolvable":
      return { label: "Unresolvable", dot: RECEIPT_COLORS.faint };
    default:
      // An outcome this version does not recognise is unknown, not a verdict of its own.
      return { label: "Unknown outcome", dot: RECEIPT_COLORS.faint };
  }
}

/** Score colors on the light person page: amber below 65, neutral to 75, green from 75. */
export function scoreInk(score: number): { mark: string; text: string } {
  if (score >= 75) return { mark: RECEIPT_COLORS.good, text: RECEIPT_COLORS.good };
  if (score >= 65) return { mark: RECEIPT_COLORS.neutral, text: "#4A4A4A" };
  return { mark: RECEIPT_COLORS.low, text: RECEIPT_COLORS.low };
}
