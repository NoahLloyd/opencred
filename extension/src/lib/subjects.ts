import bundledData from '../data/subjects.json';
import type { Claim, ConfidenceLevel, Interval80, Subject } from './types';

export const BUNDLED_SUBJECTS: Subject[] = bundledData as Subject[];

export interface SubjectIndex {
  all: Subject[];
  bySlug: Map<string, Subject>;
  byXHandle: Map<string, Subject>;
  byLinkedInKey: Map<string, Subject>;
  byBlueskyHandle: Map<string, Subject>;
}

const RESERVED_X_PATHS = new Set([
  'home',
  'explore',
  'notifications',
  'messages',
  'i',
  'search',
  'settings',
  'compose',
  'intent',
  'hashtag',
  'login',
  'logout',
  'signup',
  'tos',
  'privacy',
  'about',
  'jobs',
  'lists',
  'bookmarks',
  'communities',
]);

export function normalizeLinkedInSlug(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
  if (cleaned.startsWith('company/') || cleaned.startsWith('in/')) {
    return cleaned;
  }
  return `in/${cleaned}`;
}

export function extractXHandleFromHref(href: string, baseOrigin = 'https://x.com'): string | null {
  try {
    const url = new URL(href, baseOrigin);
    const host = url.hostname.toLowerCase();
    if (
      host !== 'x.com' &&
      host !== 'www.x.com' &&
      host !== 'twitter.com' &&
      host !== 'www.twitter.com' &&
      host !== new URL(baseOrigin).hostname.toLowerCase()
    ) {
      return null;
    }
    const match = url.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/?$/);
    const rawHandle = match?.[1];
    if (!rawHandle) return null;
    const handle = rawHandle.toLowerCase();
    if (RESERVED_X_PATHS.has(handle)) return null;
    return handle;
  } catch {
    return null;
  }
}

export const LINKEDIN_ROOT_PATH_RE = /^\/(in|company)\/([^/?#]+)\/?$/i;

export function extractLinkedInKeyFromHref(href: string, baseOrigin = 'https://www.linkedin.com'): string | null {
  try {
    const url = new URL(href, baseOrigin);
    const host = url.hostname.toLowerCase();
    if (
      host !== 'linkedin.com' &&
      host !== 'www.linkedin.com' &&
      !host.endsWith('.linkedin.com') &&
      host !== new URL(baseOrigin).hostname.toLowerCase()
    ) {
      return null;
    }
    const match = url.pathname.match(LINKEDIN_ROOT_PATH_RE);
    const rawKind = match?.[1];
    const rawSlug = match?.[2];
    if (!rawKind || !rawSlug) return null;
    const kind = rawKind.toLowerCase();
    const slug = decodeURIComponent(rawSlug).toLowerCase().replace(/\/+$/, '');
    if (!slug || slug.includes('/')) return null;
    return `${kind}/${slug}`;
  } catch {
    return null;
  }
}

export const BLUESKY_ROOT_PATH_RE = /^\/profile\/([^/?#]+)\/?$/i;
export const BLUESKY_HANDLE_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

export function normalizeBlueskyHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function extractBlueskyHandleFromHref(
  href: string,
  baseOrigin = 'https://bsky.app',
): string | null {
  try {
    const url = new URL(href, baseOrigin);
    const host = url.hostname.toLowerCase();
    if (
      host !== 'bsky.app' &&
      host !== 'www.bsky.app' &&
      host !== new URL(baseOrigin).hostname.toLowerCase()
    ) {
      return null;
    }
    const match = url.pathname.match(BLUESKY_ROOT_PATH_RE);
    const rawSegment = match?.[1];
    if (!rawSegment) return null;
    const handle = normalizeBlueskyHandle(decodeURIComponent(rawSegment));
    if (!handle || handle.startsWith('did:') || handle.includes('/')) return null;
    if (!BLUESKY_HANDLE_RE.test(handle)) return null;
    return handle;
  } catch {
    return null;
  }
}

export function buildSubjectIndex(subjects: Subject[]): SubjectIndex {
  const bySlug = new Map<string, Subject>();
  const byXHandle = new Map<string, Subject>();
  const byLinkedInKey = new Map<string, Subject>();
  const byBlueskyHandle = new Map<string, Subject>();

  for (const subject of subjects) {
    if (!subject?.slug || !subject?.name) continue;
    bySlug.set(subject.slug, subject);
    if (subject.x_handle) {
      byXHandle.set(subject.x_handle.trim().toLowerCase(), subject);
    }
    if (subject.linkedin_slug) {
      byLinkedInKey.set(normalizeLinkedInSlug(subject.linkedin_slug), subject);
    }
    if (subject.bluesky_handle) {
      const normalized = normalizeBlueskyHandle(subject.bluesky_handle);
      if (normalized) {
        byBlueskyHandle.set(normalized, subject);
      }
    }
  }

  return {
    all: subjects,
    bySlug,
    byXHandle,
    byLinkedInKey,
    byBlueskyHandle,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isValidClaim(value: unknown): value is Claim {
  if (!isPlainObject(value)) return false;
  if (typeof value.outcome !== 'string') return false;
  const hasText = typeof value.proposition === 'string' || typeof value.quote === 'string';
  if (!hasText) return false;
  if (value.source_url !== undefined && typeof value.source_url !== 'string') return false;
  if (value.said_on !== undefined && typeof value.said_on !== 'string') return false;
  return true;
}

function isValidConfidence(value: unknown): value is ConfidenceLevel {
  return value === 'high' || value === 'medium' || value === 'low';
}

function isValidInterval80(value: unknown): value is Interval80 {
  if (!Array.isArray(value) || value.length !== 2) return false;
  const [low, high] = value;
  return (
    typeof low === 'number' &&
    Number.isFinite(low) &&
    typeof high === 'number' &&
    Number.isFinite(high) &&
    low <= high
  );
}

function isValidSubScoreEntry(value: unknown): boolean {
  if (typeof value === 'number') {
    return Number.isFinite(value);
  }
  if (!isPlainObject(value)) return false;
  if (typeof value.score !== 'number' || !Number.isFinite(value.score)) return false;
  if (value.confidence !== undefined && !isValidConfidence(value.confidence)) return false;
  if (
    value.n_resolved !== undefined &&
    (typeof value.n_resolved !== 'number' || !Number.isFinite(value.n_resolved))
  ) {
    return false;
  }
  if (value.interval_80 !== undefined && value.interval_80 !== null && !isValidInterval80(value.interval_80)) {
    return false;
  }
  return true;
}

function isValidSubScores(value: unknown): boolean {
  if (!isPlainObject(value)) return false;
  for (const val of Object.values(value)) {
    if (!isValidSubScoreEntry(val)) {
      return false;
    }
  }
  return true;
}

export function isValidSubjectList(value: unknown): value is Subject[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  return value.every((item) => {
    if (!isPlainObject(item)) return false;
    if (typeof item.slug !== 'string' || item.slug.trim().length === 0) return false;
    if (typeof item.name !== 'string' || item.name.trim().length === 0) return false;
    if (typeof item.role !== 'string') return false;
    if (typeof item.score !== 'number' || !Number.isFinite(item.score)) return false;
    if (typeof item.n_resolved !== 'number' || !Number.isFinite(item.n_resolved)) return false;
    if (item.confidence !== undefined && !isValidConfidence(item.confidence)) return false;
    if (item.interval_80 !== undefined && item.interval_80 !== null && !isValidInterval80(item.interval_80)) {
      return false;
    }
    if (item.x_handle !== null && item.x_handle !== undefined && typeof item.x_handle !== 'string') {
      return false;
    }
    if (
      item.linkedin_slug !== null &&
      item.linkedin_slug !== undefined &&
      typeof item.linkedin_slug !== 'string'
    ) {
      return false;
    }
    if (
      item.bluesky_handle !== null &&
      item.bluesky_handle !== undefined &&
      typeof item.bluesky_handle !== 'string'
    ) {
      return false;
    }
    if (!isValidSubScores(item.sub_scores)) return false;
    if (item.claims !== undefined) {
      if (!Array.isArray(item.claims)) return false;
      if (!item.claims.every(isValidClaim)) return false;
    }
    return true;
  });
}
