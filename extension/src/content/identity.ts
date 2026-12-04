/**
 * Decides whose record, if anyone's, belongs beside an element of the host page.
 *
 * One rule governs every function here: a record is attached to an account only on evidence that
 * names that account.
 *   - A profile header is matched only by the handle in the page URL. The handle the header itself
 *     displays can veto the match (the page may still show the previous profile) but never makes one.
 *   - A post is matched only by its author link: the display-name link whose own address is the
 *     author's profile, paired with the "@handle" link to the same profile.
 *   - Mentions, affiliation badges, bios and any other text never match.
 *
 * These functions only read the DOM; mounting lives in matchers.ts. They use no layout or style
 * information, so the same code runs in the fixture tests.
 */
import {
  extractBlueskyHandleFromHref,
  extractXHandleFromHref,
  extractXStatusAuthorFromHref,
  normalizeBlueskyHandle,
  xProfilePageHandle,
  type SubjectIndex,
} from '../lib/subjects';
import type { Subject } from '../lib/types';

const HIDDEN_SELECTOR = '.visually-hidden, .sr-only, [hidden]';
const BIDI_MARKS_RE = /[‎‏‪-‮⁦-⁩]/g;
const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

/** The text a person can see inside an element, with runs of whitespace collapsed. */
export function getVisibleText(root: Element): string {
  if (root.closest(HIDDEN_SELECTOR)) return '';
  const parts: string[] = [];
  const visit = (node: Node): void => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === TEXT_NODE) {
        const text = child.textContent?.trim();
        if (text) parts.push(text);
      } else if (child.nodeType === ELEMENT_NODE) {
        if ((child as Element).matches(HIDDEN_SELECTOR)) continue;
        visit(child);
      }
    }
  };
  visit(root);
  return parts.join(' ').replace(BIDI_MARKS_RE, '').replace(/\s+/g, ' ').trim();
}

/**
 * The handles an element displays as a line of their own ("@handle" and nothing else in the
 * innermost element). Handles inside links or inside `excludeSelector` are ignored: those are
 * mentions, not the header's own handle line.
 */
function displayedHandles(root: Element, handlePattern: RegExp, excludeSelector?: string): string[] {
  const found: string[] = [];
  const candidates = [root, ...Array.from(root.querySelectorAll('*'))];
  for (const el of candidates) {
    if (el.children.length > 0) continue;
    if (el.closest('a')) continue;
    if (excludeSelector && el.closest(excludeSelector)) continue;
    const text = getVisibleText(el);
    const match = text.match(handlePattern);
    const handle = match?.[1];
    if (handle) found.push(handle.toLowerCase());
  }
  return found;
}

/**
 * The handle lines displayed next to a header element: those in the nearest enclosing block, up to
 * `maxLevels` ancestors above the header, that displays any handle line at all.
 */
function displayedHandlesNear(
  header: Element,
  maxLevels: number,
  handlePattern: RegExp,
  excludeSelector?: string,
): string[] {
  let current: Element | null = header;
  for (let level = 0; level <= maxLevels && current; level += 1) {
    const found = displayedHandles(current, handlePattern, excludeSelector);
    if (found.length > 0) return found;
    current = current.parentElement;
    if (current && current.matches('main, body, html')) break;
  }
  return [];
}

// ---------------------------------------------------------------------------- X

export const X_LEGACY_HEADER_SELECTOR = '[data-testid="UserName"]';
export const X_LEGACY_NAME_SELECTOR = '[data-testid="User-Name"]';
export const X_LEGACY_HOVER_CARD_SELECTOR = '[data-testid="HoverCard"]';
/** The profile header: the logged-in testid, or the page heading of the logged-out site. */
export const X_HEADER_SELECTOR = `${X_LEGACY_HEADER_SELECTOR}, main h1`;
/** Blocks that belong to one author: a post, or the logged-in name block and hover card. */
export const X_AUTHOR_SCOPE_SELECTOR = `article, ${X_LEGACY_NAME_SELECTOR}, ${X_LEGACY_HOVER_CARD_SELECTOR}`;

const X_HANDLE_LINE_RE = /^@([A-Za-z0-9_]{1,15})$/;
const X_POST_BODY_SELECTOR = '[data-testid="tweetText"], [data-testid="UserDescription"], [lang]';

/**
 * The subject whose profile header this is, or null. The page URL alone names the account. The
 * logged-out heading (`main h1`) is a generic element, so it must also display that same handle;
 * the logged-in header is matched by its testid and is only vetoed by a different displayed handle.
 */
export function resolveXProfileHeader(
  header: Element,
  pathname: string,
  index: SubjectIndex,
): Subject | null {
  const pageHandle = xProfilePageHandle(pathname);
  if (!pageHandle) return null;
  const subject = index.byXHandle.get(pageHandle);
  if (!subject) return null;

  if (header.matches(X_LEGACY_HEADER_SELECTOR)) {
    const shown = displayedHandles(header, X_HANDLE_LINE_RE);
    return shown.length === 0 || shown.includes(pageHandle) ? subject : null;
  }

  if (header.closest(`article, ${X_LEGACY_HEADER_SELECTOR}`)) return null;
  const shown = displayedHandlesNear(header, 3, X_HANDLE_LINE_RE);
  return shown.includes(pageHandle) ? subject : null;
}

export interface XAuthorMatch {
  subject: Subject;
  /** The author's display-name link; the mark goes beside it. */
  nameAnchor: HTMLAnchorElement;
}

/**
 * The author of a post or name block, if the author is a subject.
 *
 * The author is the first profile in the block that has both a display-name link (visible text
 * that is not an "@handle") and an "@handle" link to the same address. Links with no text
 * (avatars, affiliation badges), "@handle" links on their own (mentions, "Replying to") and name
 * links without a handle link ("X reposted") are never author links. When the block links to a
 * post, the post's address must name the same author. If the author found this way is not a
 * subject the answer is null: no other link in the block is tried.
 *
 * The mark goes beside the author's name link nearest before the "@handle" link, so an avatar
 * link that happens to carry text (initials) is not taken for the name.
 */
export function resolveXAuthor(
  scope: Element,
  index: SubjectIndex,
  origin: string,
): XAuthorMatch | null {
  // Per profile, in document order: its text links, and whether its "@handle" link was seen.
  const nameAnchors = new Map<string, HTMLAnchorElement>();
  const handleLinks = new Set<string>();
  const postAuthors = new Set<string>();

  for (const anchor of Array.from(scope.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
    // Links inside a nested post or name block belong to that block's author, not this one's.
    if (anchor.closest(X_AUTHOR_SCOPE_SELECTOR) !== scope) continue;
    const body = anchor.closest(X_POST_BODY_SELECTOR);
    if (body && body !== scope && scope.contains(body)) continue;

    const href = anchor.getAttribute('href');
    if (!href) continue;

    const postAuthor = extractXStatusAuthorFromHref(href, origin);
    if (postAuthor) {
      postAuthors.add(postAuthor);
      continue;
    }

    const handle = extractXHandleFromHref(href, origin);
    if (!handle) continue;
    const text = getVisibleText(anchor);
    if (!text) continue;
    if (text.startsWith('@')) {
      if (text.slice(1).toLowerCase() === handle) handleLinks.add(handle);
      continue;
    }
    // Keep the first name link's position in the order of profiles, but let a later name link
    // replace it until the profile's "@handle" link has been seen.
    if (!handleLinks.has(handle) || !nameAnchors.has(handle)) nameAnchors.set(handle, anchor);
  }

  for (const [handle, nameAnchor] of nameAnchors) {
    if (!handleLinks.has(handle)) continue;
    // This is the author. Stop here whether or not the author is a subject.
    if (postAuthors.size > 0 && !postAuthors.has(handle)) return null;
    const subject = index.byXHandle.get(handle);
    return subject ? { subject, nameAnchor } : null;
  }
  return null;
}

/** Every element on an X page that can carry a mark: profile headers and author blocks. */
export const X_CONTAINER_SELECTOR = `${X_AUTHOR_SCOPE_SELECTOR}, ${X_HEADER_SELECTOR}`;

export interface XContainerMatch {
  subject: Subject;
  /** The author's display-name link, or null for a profile header. */
  anchor: HTMLAnchorElement | null;
}

/**
 * The subject whose record belongs beside one element matched by X_CONTAINER_SELECTOR, or null.
 * This is the whole decision for X; matchers.ts only mounts what it returns.
 */
export function resolveXContainer(
  container: Element,
  pathname: string,
  index: SubjectIndex,
  origin: string,
): XContainerMatch | null {
  if (container.matches(X_HEADER_SELECTOR)) {
    // A profile header: only the handle in the page URL names the account.
    const subject = resolveXProfileHeader(container, pathname, index);
    return subject ? { subject, anchor: null } : null;
  }
  // A post, name block or hover card: only its author link names the account. Where the logged-in
  // name block is present it is the unit, and the post or card around it defers to it.
  if (!container.matches(X_LEGACY_NAME_SELECTOR) && container.querySelector(X_LEGACY_NAME_SELECTOR)) {
    return null;
  }
  const author = resolveXAuthor(container, index, origin);
  return author ? { subject: author.subject, anchor: author.nameAnchor } : null;
}

// ---------------------------------------------------------------------- Bluesky

export const BLUESKY_PROFILE_HEADER_SELECTOR = '[data-testid="profileHeaderDisplayName"]';
export const BLUESKY_ANCHOR_SELECTOR = 'a[href*="/profile/"]';
export const BLUESKY_PROFILE_CARD_SELECTOR = '[data-testid^="profileCard-"]';
/** Text written by users: post bodies and bios. Links inside are mentions, never author links. */
export const BLUESKY_USER_TEXT_SELECTOR =
  '[data-testid="postText"], [data-testid="profileHeaderDescription"], [data-word-wrap]';
const BLUESKY_NAV_SELECTOR = 'nav, [role="navigation"]';
const BLUESKY_ROW_STOP_SELECTOR =
  'article, main, body, [data-testid^="feedItem"], [data-testid^="postThreadItem"], [data-testid^="profileCard-"]';
const BLUESKY_HANDLE_LINE_RE =
  /^@([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)$/i;

/**
 * The subject whose Bluesky profile header this is, or null. Only the handle in the page URL
 * names the account: a `/profile/did:...` address names no handle, so it matches nobody, and
 * nothing in the header or the bio is read to find one. A different handle line displayed beside
 * the header vetoes the match.
 */
export function resolveBlueskyProfileHeader(
  header: Element,
  pathname: string,
  index: SubjectIndex,
  origin: string,
): Subject | null {
  const pageHandle = extractBlueskyHandleFromHref(pathname, origin);
  if (!pageHandle) return null;
  const subject = index.byBlueskyHandle.get(pageHandle);
  if (!subject) return null;
  const shown = displayedHandlesNear(header, 3, BLUESKY_HANDLE_LINE_RE, BLUESKY_USER_TEXT_SELECTOR);
  return shown.length === 0 || shown.includes(pageHandle) ? subject : null;
}

function isBlueskyHandleLinkFor(anchor: Element, handle: string, origin: string): boolean {
  const href = anchor.getAttribute('href');
  if (!href || extractBlueskyHandleFromHref(href, origin) !== handle) return false;
  const text = getVisibleText(anchor);
  return text.startsWith('@') && normalizeBlueskyHandle(text) === handle;
}

/**
 * True when a Bluesky profile link is an author link: a display-name link paired with an
 * "@handle" link to the same profile in the same row, or the link that is a profile card for that
 * profile. Links inside post text or a bio, "@handle" links on their own, and name links with no
 * handle beside them ("Reposted by ...") are not author links.
 */
export function isBlueskyAuthorLink(anchor: Element, handle: string, origin: string): boolean {
  if (anchor.closest(BLUESKY_USER_TEXT_SELECTOR)) return false;
  const text = getVisibleText(anchor);
  if (!text || text.startsWith('@')) return false;

  const card = anchor.closest(BLUESKY_PROFILE_CARD_SELECTOR);
  if (card) {
    const cardId = (card.getAttribute('data-testid') ?? '').toLowerCase();
    if (cardId === `profilecard-${handle}` || cardId.startsWith(`profilecard-${handle}-`)) return true;
  }

  // The "@handle" link sits in the same row as the name: look no further than two levels up, and
  // never across a whole post, card or page, where a handle link could belong to someone else.
  let row: Element | null = anchor.parentElement;
  for (let level = 0; level < 2 && row; level += 1) {
    if (row.matches(BLUESKY_ROW_STOP_SELECTOR)) break;
    for (const other of Array.from(row.querySelectorAll(BLUESKY_ANCHOR_SELECTOR))) {
      if (other !== anchor && isBlueskyHandleLinkFor(other, handle, origin)) return true;
    }
    row = row.parentElement;
  }
  return false;
}

/**
 * The subject whose record belongs beside one Bluesky profile link, or null. This is the whole
 * decision for links on Bluesky: the link must be a subject's author link (see
 * isBlueskyAuthorLink) outside the navigation and the profile header.
 */
export function resolveBlueskyAuthorAnchor(
  anchor: Element,
  index: SubjectIndex,
  origin: string,
): { subject: Subject; handle: string } | null {
  if (anchor.closest(BLUESKY_NAV_SELECTOR)) return null;
  if (anchor.closest(BLUESKY_PROFILE_HEADER_SELECTOR)) return null;
  const href = anchor.getAttribute('href');
  const handle = href ? extractBlueskyHandleFromHref(href, origin) : null;
  if (!handle) return null;
  const subject = index.byBlueskyHandle.get(handle);
  if (!subject || !isBlueskyAuthorLink(anchor, handle, origin)) return null;
  return { subject, handle };
}
