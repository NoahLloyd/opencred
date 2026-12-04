import type { Claim } from './types';

const OPENCRED_ORIGIN = 'https://opencred.ai';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export interface RationaleBullet {
  text: string;
  citations: number[];
}

export type RationalePart =
  | { kind: 'text'; text: string }
  | { kind: 'cite'; nums: number[] };

export function isSafeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Resolves an asset path from the dataset (an avatar) to a URL on opencred.ai. Anything hosted
 * elsewhere is refused, so the extension only ever loads images from opencred.ai.
 */
export function resolveAssetUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('//')) return null;
  if (trimmed.startsWith('/')) {
    return `${OPENCRED_ORIGIN}${trimmed}`;
  }
  const safe = isSafeHttpUrl(trimmed);
  if (!safe) return null;
  try {
    return new URL(safe).origin === OPENCRED_ORIGIN ? safe : null;
  } catch {
    return null;
  }
}

export function formatIntegerScore(score: number): string {
  if (!Number.isFinite(score)) return '0';
  return String(Math.round(score));
}

export function extractYear(raw: string | null | undefined): string {
  if (!raw) return '';
  const match = raw.match(/\b(\d{4})\b/);
  return match?.[1] ?? '';
}

export function formatDateHuman(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const ymd = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) {
    const year = ymd[1];
    const monthIndex = Number(ymd[2]) - 1;
    const day = Number(ymd[3]);
    const month = SHORT_MONTHS[monthIndex];
    if (month && day >= 1 && day <= 31) {
      return `${month} ${day}, ${year}`;
    }
  }
  const ym = trimmed.match(/^(\d{4})-(\d{2})$/);
  if (ym) {
    const month = SHORT_MONTHS[Number(ym[2]) - 1];
    if (month) return `${month} ${ym[1]}`;
  }
  const year = extractYear(trimmed);
  return year || trimmed;
}

export function formatDateMonthYear(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const ym = trimmed.match(/^(\d{4})-(\d{2})/);
  if (ym) {
    const month = SHORT_MONTHS[Number(ym[2]) - 1];
    if (month) return `${month} ${ym[1]}`;
  }
  return extractYear(trimmed);
}

export function detectSourceKind(sourceUrl: string | null | undefined): 'x' | 'bluesky' | 'linkedin' | 'web' {
  const safe = isSafeHttpUrl(sourceUrl);
  if (!safe) return 'web';
  try {
    const host = new URL(safe).hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'x.com' || host === 'twitter.com' || host === 'mobile.twitter.com') {
      return 'x';
    }
    if (host === 'bsky.app') {
      return 'bluesky';
    }
    if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
      return 'linkedin';
    }
  } catch {
    return 'web';
  }
  return 'web';
}

export function extractHostLabel(rawUrl: string | null | undefined): string {
  const safe = isSafeHttpUrl(rawUrl);
  if (!safe) return '';
  try {
    return new URL(safe).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function formatClaimTypeLabel(type: string | null | undefined): string {
  switch ((type ?? '').toLowerCase()) {
    case 'factual':
      return 'Factual';
    case 'promise':
      return 'Promise';
    case 'prediction':
      return 'Prediction';
    case 'guidance':
      return 'Guidance';
    default:
      return 'Claim';
  }
}

function splitSentences(raw: string): string[] {
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  // Split on sentence boundaries while avoiding decimals (1.12), abbreviations (U.S., e.g.), and initials.
  const sentences: string[] = [];
  let start = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    if (ch !== '.' && ch !== '!' && ch !== '?') continue;
    const next = normalized[i + 1];
    const afterNext = normalized[i + 2];
    if (next !== ' ' || !afterNext) continue;

    // Look back to skip common abbreviations like "U.S.", "(e.g.", "i.e.", "Mr.", "Dr.", "No.", "vs."
    const prevSlice = normalized.slice(Math.max(0, i - 6), i + 1);
    if (/(?:^|[\s(])(?:U\.S\.|e\.g\.|i\.e\.|Mr\.|Mrs\.|Ms\.|Dr\.|No\.|vs\.|Jan\.|Feb\.|Dec\.|[A-Z]\.)$/i.test(prevSlice)) {
      continue;
    }
    if (/[A-Z0-9"“(\u{1D54F}]/u.test(afterNext)) {
      const part = normalized.slice(start, i + 1).trim();
      if (part) sentences.push(part);
      start = i + 2;
    }
  }
  const tail = normalized.slice(start).trim();
  if (tail) sentences.push(tail);
  return sentences;
}

export function parseRationaleBullets(rationale: string | null | undefined): RationaleBullet[] {
  if (!rationale || typeof rationale !== 'string') return [];
  const sentences = splitSentences(rationale);
  if (sentences.length === 0) return [];

  const bullets: RationaleBullet[] = [];
  for (const sentence of sentences) {
    const citations: number[] = [];
    const seen = new Set<number>();

    const cleaned = sentence
      .replace(/\s*\((?:E\d+(?:\s*,\s*E\d+)*)\)/g, (match) => {
        for (const numMatch of match.matchAll(/E(\d+)/g)) {
          const num = Number(numMatch[1]);
          if (Number.isFinite(num) && num > 0 && !seen.has(num)) {
            seen.add(num);
            citations.push(num);
          }
        }
        return '';
      })
      .replace(/\s+([.,;:!?])/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleaned) continue;

    // Group very short trailing fragments with the previous bullet when appropriate.
    if (bullets.length > 0 && cleaned.length < 48 && citations.length === 0) {
      const prev = bullets[bullets.length - 1];
      if (prev) {
        prev.text = `${prev.text} ${cleaned}`;
        continue;
      }
    }

    bullets.push({ text: cleaned, citations });
  }

  return bullets.slice(0, 4);
}

/**
 * Splits a rationale into clean prose chunks and inline evidence citation references `(E1)` / `(E2, E3)`
 * so the reading canvas can render a calm plainspoken explanation with clickable source numbers.
 */
export function parseRationaleParts(rationale: string | null | undefined): RationalePart[] {
  if (!rationale || typeof rationale !== 'string') return [];
  const normalized = rationale.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  const parts: RationalePart[] = [];
  const re = /\s*\((E\d+(?:\s*,\s*E\d+)*)\)/g;
  let lastIndex = 0;

  for (const match of normalized.matchAll(re)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      const chunk = normalized.slice(lastIndex, start);
      if (chunk) parts.push({ kind: 'text', text: chunk });
    }
    const nums: number[] = [];
    const seen = new Set<number>();
    for (const numMatch of (match[1] ?? '').matchAll(/E(\d+)/g)) {
      const num = Number(numMatch[1]);
      if (Number.isFinite(num) && num > 0 && !seen.has(num)) {
        seen.add(num);
        nums.push(num);
      }
    }
    if (nums.length > 0) {
      parts.push({ kind: 'cite', nums });
    }
    lastIndex = start + match[0].length;
  }

  if (lastIndex < normalized.length) {
    const tail = normalized.slice(lastIndex);
    if (tail) parts.push({ kind: 'text', text: tail });
  }
  return parts;
}

export function summarizeCriteria(criteria: string | null | undefined): {
  summary: string;
  full: string;
} {
  if (!criteria || typeof criteria !== 'string') {
    return { summary: '', full: '' };
  }
  const clean = criteria.replace(/\s+/g, ' ').trim();
  if (!clean) return { summary: '', full: '' };

  const sentences = splitSentences(clean);
  if (sentences.length === 0) {
    return { summary: clean, full: clean };
  }

  // Prefer the first 1-2 sentences up to ~170 characters.
  let summary = sentences[0] ?? clean;
  if (summary.length < 110 && sentences[1] && summary.length + sentences[1].length + 1 <= 185) {
    summary = `${summary} ${sentences[1]}`;
  }
  if (summary.length > 185) {
    const cut = summary.slice(0, 182);
    const space = cut.lastIndexOf(' ');
    summary = `${(space > 120 ? cut.slice(0, space) : cut).replace(/[,;:\s]+$/, '')}...`;
  }
  return { summary, full: clean };
}

export function claimSidebarLabel(claim: Claim): string {
  const raw = (claim.quote || claim.proposition || '').replace(/\s+/g, ' ').trim();
  return raw.replace(/^[“”"']+|[“”"']+$/g, '');
}

export function initialsForName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

/**
 * What the record says about agreement on a claim, in a few words. Agreement is stated only when
 * the claim has two or more verdicts and the record says they did not disagree; a claim with one
 * verdict has nothing to agree with, so only the count is given.
 */
export function judgesLabel(claim: Pick<Claim, 'judges_disagree' | 'checked'>): string {
  if (claim.judges_disagree === true) return 'Judges disagreed';
  const verdicts = claim.checked?.verdicts;
  if (typeof verdicts !== 'number' || !Number.isFinite(verdicts) || verdicts < 1) return '';
  const count = Math.round(verdicts);
  if (count < 2) return '1 verdict';
  return claim.judges_disagree === false ? `${count} verdicts agreed` : `${count} verdicts`;
}
