import bundledData from '../data/subjects.json';
import type { Claim, Interval80, Subject } from './types';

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

/** The tabs of an X profile page. On each of them the page header is the profile's own header. */
const X_PROFILE_TABS = new Set(['with_replies', 'reposts', 'media', 'highlights', 'articles', 'likes']);

/**
 * The handle an X page URL names as its profile: `/handle` or `/handle/<profile tab>`. Any other
 * path (a post, a list, search, settings) names no profile.
 */
export function xProfilePageHandle(pathname: string): string | null {
  const match = pathname.match(/^\/([A-Za-z0-9_]{1,15})(?:\/([a-z_]+))?\/?$/);
  const rawHandle = match?.[1];
  if (!rawHandle) return null;
  if (match?.[2] && !X_PROFILE_TABS.has(match[2])) return null;
  return extractXHandleFromHref(`/${rawHandle}`);
}

/** The author handle in a link to an X post (`/handle/status/<id>`), or null for any other link. */
export function extractXStatusAuthorFromHref(href: string, baseOrigin = 'https://x.com'): string | null {
  try {
    const url = new URL(href, baseOrigin);
    const match = url.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/status\/\d+(?:\/|$)/);
    const rawHandle = match?.[1];
    if (!rawHandle) return null;
    return extractXHandleFromHref(`/${rawHandle}`, baseOrigin);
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

/**
 * Builds the lookup tables used for matching. A handle that two different subjects claim is left
 * out altogether: showing nothing is better than showing one person's record on the other's account.
 */
export function buildSubjectIndex(subjects: Subject[]): SubjectIndex {
  const bySlug = new Map<string, Subject>();
  const byXHandle = new Map<string, Subject>();
  const byLinkedInKey = new Map<string, Subject>();
  const byBlueskyHandle = new Map<string, Subject>();
  const all: Subject[] = [];

  // Handles already seen on two subjects, per table.
  const ambiguousKeys = new Map<Map<string, Subject>, Set<string>>([
    [byXHandle, new Set()],
    [byLinkedInKey, new Set()],
    [byBlueskyHandle, new Set()],
  ]);
  const addHandle = (map: Map<string, Subject>, key: string, subject: Subject): void => {
    const dropped = ambiguousKeys.get(map);
    if (!key || !dropped || dropped.has(key)) return;
    if (map.has(key)) {
      map.delete(key);
      dropped.add(key);
      return;
    }
    map.set(key, subject);
  };

  for (const subject of subjects) {
    if (!subject?.slug || !subject?.name) continue;
    if (bySlug.has(subject.slug)) continue;
    bySlug.set(subject.slug, subject);
    all.push(subject);
    if (subject.x_handle) {
      addHandle(byXHandle, subject.x_handle.trim().replace(/^@+/, '').toLowerCase(), subject);
    }
    if (subject.linkedin_slug && subject.linkedin_slug.trim()) {
      addHandle(byLinkedInKey, normalizeLinkedInSlug(subject.linkedin_slug), subject);
    }
    if (subject.bluesky_handle) {
      addHandle(byBlueskyHandle, normalizeBlueskyHandle(subject.bluesky_handle), subject);
    }
  }

  return {
    all,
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
  if (value.source_url !== undefined && value.source_url !== null && typeof value.source_url !== 'string') {
    return false;
  }
  if (value.said_on !== undefined && value.said_on !== null && typeof value.said_on !== 'string') {
    return false;
  }
  return true;
}

/** A confidence may be any string or absent; `normalizeConfidence` decides what it states. */
function isOptionalString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === 'string';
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
  if (!isOptionalString(value.confidence)) return false;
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

export function isValidSubject(item: unknown): item is Subject {
  if (!isPlainObject(item)) return false;
  if (typeof item.slug !== 'string' || item.slug.trim().length === 0) return false;
  if (typeof item.name !== 'string' || item.name.trim().length === 0) return false;
  if (typeof item.role !== 'string') return false;
  if (typeof item.score !== 'number' || !Number.isFinite(item.score)) return false;
  if (typeof item.n_resolved !== 'number' || !Number.isFinite(item.n_resolved)) return false;
  if (!isOptionalString(item.confidence)) return false;
  if (item.insufficient_record !== undefined && typeof item.insufficient_record !== 'boolean') {
    return false;
  }
  if (item.interval_80 !== undefined && item.interval_80 !== null && !isValidInterval80(item.interval_80)) {
    return false;
  }
  if (item.avatar !== null && item.avatar !== undefined && typeof item.avatar !== 'string') {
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
}

/**
 * The valid subjects in a list from the API or the cache. An entry that fails validation is
 * skipped and the rest are kept, so one unexpected value cannot discard the whole list.
 */
export function validSubjectsFrom(value: unknown): Subject[] {
  if (!Array.isArray(value)) return [];
  const subjects: Subject[] = [];
  for (const item of value) {
    const subject = parseSubject(item);
    if (subject) subjects.push(subject);
  }
  return subjects;
}

/**
 * One subject from the API or the cache, or null if it fails validation. A record the API marks
 * `insufficient_record` may carry no score at all; it is kept (the person is still listed and
 * their claims can be read) with a placeholder that is never displayed, because every display
 * goes through `scoreDisplay`, which shows "Insufficient record" for it.
 */
export function parseSubject(item: unknown): Subject | null {
  let candidate = item;
  if (
    isPlainObject(item) &&
    item.insufficient_record === true &&
    (item.score === null || item.score === undefined)
  ) {
    candidate = { ...item, score: 0 };
  }
  return isValidSubject(candidate) ? candidate : null;
}

/**
 * Merges the slim `/api/subjects` list with the bundled subjects. The API decides who is in the
 * list (people it adds appear, people it drops disappear) and supplies scores, handles and
 * `linkedin_slug` whenever it carries them. The bundled copy only fills in what the slim list
 * leaves out: `linkedin_slug` on API versions that omit the field, and sample claims.
 */
export function mergeSubjectsWithBundled(
  remote: Subject[],
  bundled: Subject[] = BUNDLED_SUBJECTS,
): Subject[] {
  const bySlug = new Map<string, Subject>();
  for (const b of bundled) {
    bySlug.set(b.slug, b);
  }
  return remote.map((item) => {
    const fallback = bySlug.get(item.slug);
    if (!fallback) return item;
    return {
      ...fallback,
      ...item,
      // What the record says about the score always comes from the API item, never from the
      // bundled copy: a field the API leaves out is "not stated", not the bundled value.
      confidence: item.confidence,
      interval_80: item.interval_80,
      sub_scores: item.sub_scores,
      insufficient_record: item.insufficient_record,
      x_handle: item.x_handle !== undefined ? item.x_handle : fallback.x_handle,
      linkedin_slug:
        item.linkedin_slug !== undefined ? item.linkedin_slug : fallback.linkedin_slug,
      bluesky_handle:
        item.bluesky_handle !== undefined ? item.bluesky_handle : fallback.bluesky_handle,
      avatar: item.avatar !== undefined ? item.avatar : fallback.avatar,
      claims:
        Array.isArray(item.claims) && item.claims.length > 0 ? item.claims : fallback.claims,
    };
  });
}
