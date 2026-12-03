import { shouldShowInlineMark, type SurfaceTheme } from '../lib/score';
import {
  extractBlueskyHandleFromHref,
  extractLinkedInKeyFromHref,
  extractXHandleFromHref,
  LINKEDIN_ROOT_PATH_RE,
  normalizeBlueskyHandle,
  type SubjectIndex,
} from '../lib/subjects';
import type { Platform, Subject } from '../lib/types';
import { createInlineMark, MARK_SIZE } from './mark';
import type { PopoverController } from './popover';

interface MountedEntry {
  slug: string;
  mark: HTMLSpanElement;
}

let mountedState = new WeakMap<Element, MountedEntry>();
const activeMarks = new Set<HTMLSpanElement>();
const ownNodes = new WeakSet<Node>();

const X_CONTAINER_SELECTOR =
  '[data-testid="User-Name"], [data-testid="UserName"], [data-testid="HoverCard"]';
const LINKEDIN_ANCHOR_SELECTOR = 'a[href*="/in/"], a[href*="/company/"]';
const LINKEDIN_H1_SELECTOR = 'main h1, h1.text-heading-xlarge, .pv-top-card h1, .org-top-card h1';
const LINKEDIN_CARD_OR_HEADER_SELECTOR =
  'article, .feed-shared-update-v2, .update-components-actor, .update-components-actor__container, .feed-shared-actor, .pv-top-card, .org-top-card, [data-urn*="urn:li:activity"]';
const LINKEDIN_POST_BODY_SELECTOR =
  'p, .update-components-text, .feed-shared-update-v2__description, .feed-shared-inline-show-more-text, .comments-comment-item__main-content, .comments-comment-entity__content';
const BLUESKY_PROFILE_HEADER_SELECTOR = '[data-testid="profileHeaderDisplayName"]';
const BLUESKY_PROFILE_HANDLE_SELECTOR = '[data-testid="profileHeaderHandle"]';
const BLUESKY_ANCHOR_SELECTOR = 'a[href*="/profile/"]';
const BLUESKY_POST_BODY_SELECTOR = '[data-testid="postText"]';
const BLUESKY_NAV_SELECTOR = 'nav, [role="navigation"]';
const BLUESKY_PROFILE_CARD_SELECTOR = '[data-testid^="profileCard-"]';
const BLUESKY_ROW_STOP_SELECTOR =
  'article, main, [data-testid^="feedItem"], [data-testid^="postThreadItem"], [data-testid^="profileCard-"]';
const BLUESKY_HANDLE_MENTION_RE =
  /@([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)/gi;
const BLUESKY_HANDLE_MENTION_TEST_RE =
  /@([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)/i;

export function isOwnMarkNode(node: Node | null): boolean {
  let current: Node | null = node;
  while (current) {
    if (ownNodes.has(current)) return true;
    current = current.parentNode;
  }
  return false;
}

export function detectPlatform(): Platform | null {
  if (import.meta.env.DEV) {
    const override = document.documentElement?.getAttribute('data-opencred-platform');
    if (override === 'x' || override === 'linkedin' || override === 'bluesky') {
      return override;
    }
  }

  const host = window.location.hostname.toLowerCase();
  if (host === 'x.com' || host.endsWith('.x.com') || host === 'twitter.com' || host.endsWith('.twitter.com')) {
    return 'x';
  }
  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
    return 'linkedin';
  }
  if (host === 'bsky.app' || host.endsWith('.bsky.app')) {
    return 'bluesky';
  }
  return null;
}

function getVisibleText(root: Element): string {
  const parts: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (isOwnMarkNode(parent)) return NodeFilter.FILTER_REJECT;
      if (parent.closest('.visually-hidden, .sr-only, [hidden]')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let current = walker.nextNode();
  while (current) {
    const text = current.textContent?.trim();
    if (text) parts.push(text);
    current = walker.nextNode();
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function findDirectTextContainer(el: Element): Element | null {
  const ariaHiddenSpan = el.querySelector('span[aria-hidden="true"]');
  if (ariaHiddenSpan && getVisibleText(ariaHiddenSpan).length > 0) {
    return ariaHiddenSpan;
  }
  const dirSpan = el.querySelector('span[dir="ltr"]');
  if (dirSpan && getVisibleText(dirSpan).length > 0) {
    return dirSpan;
  }
  return null;
}

const mountedSlugsByMark = new Map<HTMLSpanElement, string>();

function clearMounted(container: Element): void {
  const prev = mountedState.get(container);
  if (prev) {
    prev.mark.remove();
    activeMarks.delete(prev.mark);
    mountedSlugsByMark.delete(prev.mark);
    mountedState.delete(container);
  }
}

function registerMounted(container: Element, slug: string, mark: HTMLSpanElement): void {
  mountedState.set(container, { slug, mark });
  activeMarks.add(mark);
  mountedSlugsByMark.set(mark, slug);
  ownNodes.add(mark);
}

export function getMountedSlugs(): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const [mark, slug] of mountedSlugsByMark.entries()) {
    if (!mark.isConnected) {
      mountedSlugsByMark.delete(mark);
      activeMarks.delete(mark);
      continue;
    }
    if (!seen.has(slug)) {
      seen.add(slug);
      result.push(slug);
    }
  }
  return result;
}

function collectMatchingElements<T extends Element>(
  selector: string,
  roots?: Iterable<Element>,
): Set<T> {
  const results = new Set<T>();
  if (!roots) {
    document.querySelectorAll<T>(selector).forEach((el) => results.add(el));
    return results;
  }

  for (const root of roots) {
    if (!root.isConnected || isOwnMarkNode(root)) continue;
    if (root.matches(selector)) {
      results.add(root as T);
    }
    const ancestor = root.closest<T>(selector);
    if (ancestor) {
      results.add(ancestor);
    }
    root.querySelectorAll<T>(selector).forEach((el) => results.add(el));
  }
  return results;
}

function resolveXSubject(
  container: Element,
  index: SubjectIndex,
): { subject: Subject; anchor: HTMLAnchorElement | null } | null {
  const anchors = Array.from(container.querySelectorAll<HTMLAnchorElement>('a[href]'));
  const origin = window.location.origin.startsWith('http') ? window.location.origin : 'https://x.com';

  let matchedSubject: Subject | null = null;
  let displayAnchor: HTMLAnchorElement | null = null;

  for (const anchor of anchors) {
    const href = anchor.getAttribute('href');
    if (!href) continue;
    const handle = extractXHandleFromHref(href, origin);
    if (!handle) continue;
    const subject = index.byXHandle.get(handle);
    if (!subject) continue;

    matchedSubject = subject;
    const text = getVisibleText(anchor);
    if (text && !text.startsWith('@')) {
      displayAnchor = anchor;
      break;
    }
    if (!displayAnchor) {
      displayAnchor = anchor;
    }
  }

  if (matchedSubject) {
    return { subject: matchedSubject, anchor: displayAnchor };
  }

  // Profile header [data-testid="UserName"] on X often renders plain spans without an anchor.
  if (container.getAttribute('data-testid') === 'UserName') {
    const pathHandle = extractXHandleFromHref(window.location.pathname, origin);
    if (pathHandle) {
      const subject = index.byXHandle.get(pathHandle);
      if (subject) return { subject, anchor: null };
    }
    const text = getVisibleText(container);
    const handleMatch = text.match(/@([A-Za-z0-9_]{1,15})/);
    const matchedHandle = handleMatch?.[1];
    if (matchedHandle) {
      const subject = index.byXHandle.get(matchedHandle.toLowerCase());
      if (subject) return { subject, anchor: null };
    }
  }

  return null;
}

function isFlexRow(style: CSSStyleDeclaration): boolean {
  return (
    (style.display === 'flex' || style.display === 'inline-flex') &&
    (style.flexDirection === 'row' || style.flexDirection === 'row-reverse')
  );
}

function isFlexColumn(style: CSSStyleDeclaration): boolean {
  return (
    (style.display === 'flex' || style.display === 'inline-flex') &&
    (style.flexDirection === 'column' || style.flexDirection === 'column-reverse')
  );
}

function findXInlineMountTarget(
  anchor: HTMLAnchorElement,
  container: Element,
): { target: Element; inFlexRow: boolean } {
  let current: Element = anchor;
  while (current.parentElement && container.contains(current.parentElement)) {
    const parent = current.parentElement;
    const parentStyle = window.getComputedStyle(parent);
    if (isFlexRow(parentStyle) && parentStyle.justifyContent !== 'space-between') {
      return { target: current, inFlexRow: true };
    }
    if (parent === container) break;
    current = parent;
  }
  return { target: anchor, inFlexRow: false };
}

function findFirstDisplayNameTextParent(container: Element): Element | null {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (isOwnMarkNode(parent)) return NodeFilter.FILTER_REJECT;
      if (parent.closest('.visually-hidden, .sr-only, [hidden]')) return NodeFilter.FILTER_REJECT;
      const text = node.textContent?.trim();
      if (!text || text.startsWith('@')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const textNode = walker.nextNode();
  return textNode?.parentElement ?? null;
}

function findXProfileNameRow(scope: Element): Element {
  const textParent = findFirstDisplayNameTextParent(scope);
  if (!textParent) {
    return scope.firstElementChild ?? scope;
  }

  let bestFlexRow: Element | null = null;
  let bestInlineBlock: Element | null = null;
  let current: Element | null = textParent;
  while (current && scope.contains(current)) {
    const style = window.getComputedStyle(current);
    const text = getVisibleText(current);
    if (current !== scope && /(?:^|\s)@[A-Za-z0-9_]{1,15}\b/.test(text)) {
      break;
    }
    if (isFlexRow(style) && style.justifyContent !== 'space-between') {
      bestFlexRow = current;
    } else if (!isFlexColumn(style)) {
      bestInlineBlock = current;
    }
    if (current === scope) break;
    current = current.parentElement;
  }

  return bestFlexRow ?? bestInlineBlock ?? textParent;
}

function findXRightmostBadge(el: Element): Element | null {
  const candidates: Element[] = [];
  const svgs: Element[] = el.tagName.toLowerCase() === 'svg' ? [el] : [];
  svgs.push(...Array.from(el.querySelectorAll('svg')));
  for (const svg of svgs) {
    const rect = svg.getBoundingClientRect();
    if (rect.width >= 10 && rect.height >= 10) {
      candidates.push(svg);
    }
  }
  // Include X organization affiliation square badges (OpenAI, Anthropic, Tesla, X, etc.), which are small <img> elements.
  const imgs: Element[] = el.tagName.toLowerCase() === 'img' ? [el] : [];
  imgs.push(...Array.from(el.querySelectorAll('img')));
  for (const img of imgs) {
    const rect = img.getBoundingClientRect();
    if (rect.width >= 10 && rect.width <= 26 && rect.height >= 10 && rect.height <= 26) {
      candidates.push(img);
    }
  }

  let rightmost: Element | null = null;
  let maxRight = -Infinity;
  for (const badge of candidates) {
    const right = badge.getBoundingClientRect().right;
    if (right > maxRight) {
      maxRight = right;
      rightmost = badge;
    }
  }
  return rightmost;
}

function applyXMarkSpacing(mark: HTMLSpanElement, prevTarget: Element | null): void {
  const align = () => {
    if (!mark.isConnected) return;
    const parent = mark.parentElement;
    if (!parent) return;

    const parentStyle = window.getComputedStyle(parent);
    const inFlexRow = isFlexRow(parentStyle);
    const colGap = inFlexRow ? parseFloat(parentStyle.columnGap) || 0 : 0;

    const prevEl = prevTarget && prevTarget.parentElement === parent ? prevTarget : mark.previousElementSibling;
    const nextEl = mark.nextElementSibling;

    const prevStyle = prevEl ? window.getComputedStyle(prevEl) : null;
    const prevMarginRight = prevStyle ? parseFloat(prevStyle.marginRight) || 0 : 0;
    const nextStyle = nextEl ? window.getComputedStyle(nextEl) : null;
    const nextMarginLeft = nextStyle ? parseFloat(nextStyle.marginLeft) || 0 : 0;

    const badgeEl = prevEl ? findXRightmostBadge(prevEl) : null;
    const isOrgImgBadge = badgeEl?.tagName.toLowerCase() === 'img';
    let extraPrevTrailing = 0;
    if (prevEl) {
      const prevRect = prevEl.getBoundingClientRect();
      if (prevRect.width > 0) {
        let visualAnchor: Element | null = badgeEl ?? prevEl.querySelector('a[href]');
        // If the org badge <img> sits inside a bordered square frame (X's affiliation box),
        // measure from that visible frame's right edge rather than inside its border.
        if (isOrgImgBadge && badgeEl?.parentElement && prevEl.contains(badgeEl.parentElement)) {
          const frameStyle = window.getComputedStyle(badgeEl.parentElement);
          if ((parseFloat(frameStyle.borderRightWidth) || 0) > 0) {
            visualAnchor = badgeEl.parentElement;
          }
        }
        if (visualAnchor) {
          const anchorRect = visualAnchor.getBoundingClientRect();
          if (anchorRect.width > 0) {
            const diff = prevRect.right - anchorRect.right;
            if (diff > 0 && diff <= 10) {
              extraPrevTrailing = diff;
            }
          }
        }
      }
    }

    let extraNextLeading = 0;
    if (nextEl) {
      const nextRect = nextEl.getBoundingClientRect();
      if (nextRect.width > 0) {
        const firstChild = nextEl.querySelector('a[href], span');
        if (firstChild) {
          const childRect = firstChild.getBoundingClientRect();
          if (childRect.width > 0) {
            const diff = childRect.left - nextRect.left;
            if (diff > 0 && diff <= 10) {
              extraNextLeading = diff;
            }
          }
        }
      }
    }

    // Match X's own badge cadence: ~4.4px after square org frame, ~4px after circular check, ~4.5px after plain name.
    const targetLeftGap = isOrgImgBadge ? 4.4 : badgeEl ? 4.0 : 4.5;
    const targetRightGap = 4.5;

    const rawLeft = targetLeftGap - prevMarginRight - extraPrevTrailing - colGap;
    const rawRight = nextEl ? targetRightGap - nextMarginLeft - extraNextLeading - colGap : 0;
    const marginLeft = Math.round(Math.max(-4, Math.min(7, rawLeft)) * 10) / 10;
    const marginRight = nextEl ? Math.round(Math.max(-4, Math.min(7, rawRight)) * 10) / 10 : 0;

    mark.style.marginLeft = `${marginLeft}px`;
    mark.style.marginRight = `${marginRight}px`;
    mark.style.marginTop = '0';
    mark.style.marginBottom = '0';
    mark.style.top = '0';

    // Optically match vertical center to the rightmost badge (or display name anchor).
    const refEl = badgeEl ?? prevEl?.querySelector('a[href]') ?? prevEl;
    if (refEl) {
      const refRect = refEl.getBoundingClientRect();
      const markRect = mark.getBoundingClientRect();
      if (refRect.height > 0 && markRect.height > 0) {
        const refCenterY = refRect.top + refRect.height / 2;
        const markCenterY = markRect.top + markRect.height / 2;
        const deltaY = refCenterY - markCenterY;
        if (Math.abs(deltaY) > 0.25 && Math.abs(deltaY) <= 5) {
          mark.style.top = `${Math.round(deltaY * 2) / 2}px`;
        }
      }
    }
  };

  align();
  if (document.fonts && typeof document.fonts.ready?.then === 'function') {
    void document.fonts.ready.then(align);
  }
}

function mountLinkedInMarkOutsideAnchor(
  anchor: HTMLAnchorElement,
  scope: Element,
  mark: HTMLSpanElement,
): boolean {
  let mountTarget: Element = anchor;
  while (
    mountTarget.parentElement &&
    mountTarget.parentElement !== scope &&
    scope.contains(mountTarget.parentElement)
  ) {
    const parent = mountTarget.parentElement;
    if (isFlexRow(window.getComputedStyle(parent))) {
      break;
    }
    if (parent.children.length === 1 && !parent.matches('a')) {
      mountTarget = parent;
    } else {
      break;
    }
  }

  const parent = mountTarget.parentElement;
  if (!parent) return false;

  const parentStyle = window.getComputedStyle(parent);
  const targetStyle = window.getComputedStyle(mountTarget);
  const needsAbsoluteBesideTitle =
    isFlexColumn(parentStyle) ||
    (!isFlexRow(parentStyle) &&
      targetStyle.display !== 'inline' &&
      targetStyle.display !== 'inline-block' &&
      targetStyle.display !== 'inline-flex');

  mountTarget.insertAdjacentElement('afterend', mark);

  if (needsAbsoluteBesideTitle) {
    const titleEl = anchor.querySelector('.update-components-actor__title, .feed-shared-actor__title');
    const nameEl = findDirectTextContainer(titleEl ?? anchor) ?? titleEl ?? anchor;

    const measureRightEdge = (): { right: number; top: number; height: number } | null => {
      const nameRect = nameEl.getBoundingClientRect();
      if (titleEl) {
        const titleStyle = window.getComputedStyle(titleEl);
        if (titleStyle.display.startsWith('inline')) {
          const rect = titleEl.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            return {
              right: rect.right,
              top: nameRect.height > 0 ? nameRect.top : rect.top,
              height: nameRect.height > 0 ? nameRect.height : rect.height,
            };
          }
        } else {
          let maxRight = -Infinity;
          let bestRect: DOMRect | null = null;
          for (const child of Array.from(titleEl.children)) {
            if (child.classList.contains('visually-hidden') || child.classList.contains('sr-only')) {
              continue;
            }
            const rect = child.getBoundingClientRect();
            if (rect.width > 1 && rect.height > 1 && rect.right > maxRight) {
              maxRight = rect.right;
              bestRect = rect;
            }
          }
          if (bestRect) {
            return {
              right: maxRight,
              top: nameRect.height > 0 ? nameRect.top : bestRect.top,
              height: nameRect.height > 0 ? nameRect.height : bestRect.height,
            };
          }
        }
      }
      if (nameRect.width <= 0 || nameRect.height <= 0) return null;
      return { right: nameRect.right, top: nameRect.top, height: nameRect.height };
    };

    const positionMark = () => {
      if (!mark.isConnected || !parent.isConnected) return;
      const edge = measureRightEdge();
      if (!edge) return;
      if (window.getComputedStyle(parent).position === 'static') {
        (parent as HTMLElement).style.position = 'relative';
      }
      const parentRect = parent.getBoundingClientRect();
      const left = Math.round((edge.right - parentRect.left + 4.2) * 2) / 2;
      const top = Math.round((edge.top - parentRect.top + (edge.height - MARK_SIZE) / 2 - 0.5) * 2) / 2;
      mark.style.position = 'absolute';
      mark.style.left = `${left}px`;
      mark.style.top = `${top}px`;
      mark.style.margin = '0';
    };

    positionMark();
    if (document.fonts && typeof document.fonts.ready?.then === 'function') {
      void document.fonts.ready.then(positionMark);
    }
  } else if (isFlexRow(parentStyle)) {
    const colGap = parseFloat(parentStyle.columnGap) || 0;
    const prevMarginRight = parseFloat(targetStyle.marginRight) || 0;
    const marginLeft = Math.round((4.2 - prevMarginRight - colGap) * 10) / 10;
    mark.style.margin = `0 0 0 ${marginLeft}px`;
  }

  return true;
}

export function scanX(
  index: SubjectIndex,
  surface: SurfaceTheme,
  popover: PopoverController,
  roots?: Iterable<Element>,
): number {
  const containers = collectMatchingElements<Element>(X_CONTAINER_SELECTOR, roots);
  let mountedCount = 0;

  for (const container of containers) {
    // Avoid processing a User-Name nested inside a HoverCard twice; let User-Name handle itself.
    if (
      container.getAttribute('data-testid') === 'HoverCard' &&
      container.querySelector('[data-testid="User-Name"], [data-testid="UserName"]')
    ) {
      continue;
    }

    const resolved = resolveXSubject(container, index);
    const visibleResolved = resolved && shouldShowInlineMark(resolved.subject) ? resolved : null;
    const existing = mountedState.get(container);
    if (existing) {
      if (
        visibleResolved &&
        existing.slug === visibleResolved.subject.slug &&
        existing.mark.isConnected
      ) {
        continue;
      }
      clearMounted(container);
    }

    if (!visibleResolved) continue;

    const { subject, anchor } = visibleResolved;
    const mark = createInlineMark(subject, surface, popover, 'x');

    if (anchor && anchor.parentElement && container.contains(anchor.parentElement)) {
      // Walk up past React Native Web wrappers to see if the name lives in a horizontal flex-row
      // (standard feed tweet) vs a stacked flex-column (HoverCard, tweet detail header, etc.).
      const { target: mountTarget, inFlexRow } = findXInlineMountTarget(anchor, container);
      if (inFlexRow) {
        mountTarget.insertAdjacentElement('afterend', mark);
        applyXMarkSpacing(mark, mountTarget);
      } else {
        // Stacked layout (HoverCard, focal tweet header, etc.): append cleanly inside the inner
        // horizontal name+badges row so the ring NEVER drops onto a new vertical line.
        const nameRow = findXProfileNameRow(anchor);
        const lastChild = nameRow.lastElementChild;
        nameRow.appendChild(mark);
        applyXMarkSpacing(mark, lastChild);
      }
    } else {
      const nameRow = findXProfileNameRow(container);
      const lastChild = nameRow.lastElementChild;
      nameRow.appendChild(mark);
      applyXMarkSpacing(mark, lastChild);
    }

    registerMounted(container, subject.slug, mark);
    mountedCount += 1;
  }

  return mountedCount;
}

export function scanLinkedIn(
  index: SubjectIndex,
  surface: SurfaceTheme,
  popover: PopoverController,
  roots?: Iterable<Element>,
): number {
  const origin = window.location.origin.startsWith('http')
    ? window.location.origin
    : 'https://www.linkedin.com';
  let mountedCount = 0;

  // 1. Anchor-first discovery inside feed cards and profile headers.
  const anchors = collectMatchingElements<HTMLAnchorElement>(LINKEDIN_ANCHOR_SELECTOR, roots);

  for (const anchor of anchors) {
    if (!anchor.closest(LINKEDIN_CARD_OR_HEADER_SELECTOR)) continue;
    if (anchor.closest(LINKEDIN_POST_BODY_SELECTOR)) continue;

    // Exclude avatar-only links with no visible text.
    if (getVisibleText(anchor).length === 0) continue;

    const href = anchor.getAttribute('href');
    if (!href) continue;

    const key = extractLinkedInKeyFromHref(href, origin);
    if (!key) continue;

    const subject = index.byLinkedInKey.get(key);
    if (!subject) continue;

    const actorScope =
      anchor.closest('.update-components-actor__container, .update-components-actor, .feed-shared-actor') ??
      anchor;

    if (!shouldShowInlineMark(subject)) {
      clearMounted(actorScope);
      continue;
    }

    const existing = mountedState.get(actorScope);
    if (existing) {
      if (existing.slug === subject.slug && existing.mark.isConnected) {
        continue;
      }
      clearMounted(actorScope);
    }

    const mark = createInlineMark(subject, surface, popover, 'linkedin');
    const mounted = mountLinkedInMarkOutsideAnchor(anchor, actorScope, mark);
    if (!mounted) continue;

    registerMounted(actorScope, subject.slug, mark);
    mountedCount += 1;
  }

  // 2. Profile h1: match strictly against root /in/<slug> or /company/<slug> paths.
  const pageKey = LINKEDIN_ROOT_PATH_RE.test(window.location.pathname)
    ? extractLinkedInKeyFromHref(window.location.pathname, origin)
    : null;
  const rawPageSubject = pageKey ? index.byLinkedInKey.get(pageKey) ?? null : null;
  const pageSubject = rawPageSubject && shouldShowInlineMark(rawPageSubject) ? rawPageSubject : null;
  const headings = collectMatchingElements<HTMLHeadingElement>(LINKEDIN_H1_SELECTOR, roots);

  for (const heading of headings) {
    const existing = mountedState.get(heading);
    if (existing) {
      if (pageSubject && existing.slug === pageSubject.slug && existing.mark.isConnected) {
        continue;
      }
      clearMounted(heading);
    }

    if (!pageSubject) continue;

    // Avoid double-mounting if an anchor wrapping or inside <h1> already mounted a mark.
    const wrappingAnchor = heading.closest<HTMLAnchorElement>('a');
    if (wrappingAnchor && mountedState.get(wrappingAnchor)?.mark.isConnected) {
      continue;
    }
    const innerAnchors = heading.querySelectorAll<HTMLAnchorElement>('a');
    let hasInnerMounted = false;
    for (const inner of innerAnchors) {
      if (mountedState.get(inner)?.mark.isConnected) {
        hasInnerMounted = true;
        break;
      }
    }
    if (hasInnerMounted) continue;

    const mark = createInlineMark(pageSubject, surface, popover, 'linkedin');
    if (wrappingAnchor) {
      const scope = wrappingAnchor.parentElement ?? document.body;
      if (!mountLinkedInMarkOutsideAnchor(wrappingAnchor, scope, mark)) {
        continue;
      }
    } else {
      heading.appendChild(mark);
    }

    registerMounted(heading, pageSubject.slug, mark);
    mountedCount += 1;
  }

  return mountedCount;
}

function resolveBlueskyProfileHeaderSubject(
  header: Element,
  index: SubjectIndex,
  origin: string,
): Subject | null {
  const pathHandle = extractBlueskyHandleFromHref(window.location.pathname, origin);
  if (pathHandle) {
    const subject = index.byBlueskyHandle.get(pathHandle);
    if (subject) return subject;
  }

  // Fallback for /profile/did:... URLs: scan profileHeaderHandle or nearby header text for @<domain-handle>.
  const headerContainer =
    header.closest('[data-testid="profileView"]') ??
    header.parentElement?.parentElement ??
    header.parentElement;
  if (!headerContainer) return null;

  const handleEl = headerContainer.querySelector(BLUESKY_PROFILE_HANDLE_SELECTOR);
  if (handleEl) {
    const candidate = normalizeBlueskyHandle(getVisibleText(handleEl));
    if (candidate) {
      const subject = index.byBlueskyHandle.get(candidate);
      if (subject) return subject;
    }
  }

  const text = getVisibleText(headerContainer);
  for (const match of text.matchAll(BLUESKY_HANDLE_MENTION_RE)) {
    const candidate = match[1]?.toLowerCase();
    if (!candidate) continue;
    const subject = index.byBlueskyHandle.get(candidate);
    if (subject) return subject;
  }

  return null;
}

function findBlueskyFlexRow(
  anchor: HTMLAnchorElement,
): { row: Element; rowChild: Element } | null {
  let current: Element = anchor;
  for (let depth = 0; depth < 3; depth += 1) {
    const parent = current.parentElement;
    if (!parent || parent === document.body || parent.matches(BLUESKY_ROW_STOP_SELECTOR)) {
      return null;
    }
    if (isFlexRow(window.getComputedStyle(parent))) {
      return { row: parent, rowChild: current };
    }
    current = parent;
  }
  return null;
}

function isBlueskyBadgeSibling(el: Element | null): boolean {
  if (!el || isOwnMarkNode(el)) return false;
  if (el.matches('a') || el.querySelector('a[href]')) return false;
  const hasSvg = el.tagName.toLowerCase() === 'svg' || el.querySelector('svg') !== null;
  if (!hasSvg) return false;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest('svg, .visually-hidden, .sr-only, [hidden]')) {
        return NodeFilter.FILTER_REJECT;
      }
      return node.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  return walker.nextNode() === null;
}

function hasDisplayNameAnchorForHandle(
  container: Element,
  handle: string,
  origin: string,
  excludeAnchor: HTMLAnchorElement,
  directChildrenOnly = false,
): boolean {
  const candidates = directChildrenOnly
    ? Array.from(container.children).filter(
        (child): child is HTMLAnchorElement =>
          child.tagName.toLowerCase() === 'a' && child.hasAttribute('href'),
      )
    : Array.from(container.querySelectorAll<HTMLAnchorElement>(BLUESKY_ANCHOR_SELECTOR));

  for (const other of candidates) {
    if (other === excludeAnchor) continue;
    const otherHref = other.getAttribute('href');
    if (!otherHref) continue;
    if (extractBlueskyHandleFromHref(otherHref, origin) !== handle) continue;
    const otherText = getVisibleText(other);
    if (otherText.length > 0 && !otherText.startsWith('@')) {
      return true;
    }
  }
  return false;
}

function rowHasOnlyHandle(row: Element, handle: string, origin: string): boolean {
  const anchors = row.querySelectorAll<HTMLAnchorElement>(BLUESKY_ANCHOR_SELECTOR);
  for (const other of anchors) {
    if (getVisibleText(other).length === 0) continue;
    const href = other.getAttribute('href');
    if (!href) continue;
    const otherHandle = extractBlueskyHandleFromHref(href, origin);
    if (otherHandle && otherHandle !== handle) {
      return false;
    }
  }
  return true;
}

function findBlueskyAnchorDisplayRow(anchor: HTMLAnchorElement): Element {
  if (isFlexRow(window.getComputedStyle(anchor))) {
    return anchor;
  }
  const textParent = findFirstDisplayNameTextParent(anchor);
  if (!textParent) return anchor;

  let current: Element | null = textParent;
  while (current && current !== anchor && anchor.contains(current)) {
    const text = getVisibleText(current);
    if (BLUESKY_HANDLE_MENTION_TEST_RE.test(text)) {
      break;
    }
    if (isFlexRow(window.getComputedStyle(current))) {
      return current;
    }
    current = current.parentElement;
  }
  return anchor;
}

function applyBlueskyFlexMarkSpacing(
  mark: HTMLSpanElement,
  prevTarget: Element,
  afterBadge: boolean,
): void {
  const parent = mark.parentElement;
  if (!parent) return;

  const parentStyle = window.getComputedStyle(parent);
  const colGap = isFlexRow(parentStyle) ? parseFloat(parentStyle.columnGap) || 0 : 0;

  const prevStyle = window.getComputedStyle(prevTarget);
  const prevMarginRight = parseFloat(prevStyle.marginRight) || 0;
  const nextEl = mark.nextElementSibling;
  const nextStyle = nextEl ? window.getComputedStyle(nextEl) : null;
  const nextMarginLeft = nextStyle ? parseFloat(nextStyle.marginLeft) || 0 : 0;

  const targetLeftGap = afterBadge ? 2.5 : 3.5;
  const targetRightGap = 4.2;

  const marginLeft = Math.round((targetLeftGap - prevMarginRight - colGap) * 10) / 10;
  const marginRight = nextEl
    ? Math.round((targetRightGap - nextMarginLeft - colGap) * 10) / 10
    : 0;

  mark.style.margin = `0 ${marginRight}px 0 ${marginLeft}px`;
}

export function scanBluesky(
  index: SubjectIndex,
  surface: SurfaceTheme,
  popover: PopoverController,
  roots?: Iterable<Element>,
): number {
  const origin = window.location.origin.startsWith('http')
    ? window.location.origin
    : 'https://bsky.app';
  let mountedCount = 0;

  // 1. Profile header ([data-testid="profileHeaderDisplayName"]).
  const headers = collectMatchingElements<Element>(BLUESKY_PROFILE_HEADER_SELECTOR, roots);
  for (const header of headers) {
    const resolved = resolveBlueskyProfileHeaderSubject(header, index, origin);
    const subject = resolved && shouldShowInlineMark(resolved) ? resolved : null;

    const existing = mountedState.get(header);
    if (existing) {
      if (subject && existing.slug === subject.slug && existing.mark.isConnected) {
        continue;
      }
      clearMounted(header);
    }

    if (!subject) continue;

    const mark = createInlineMark(subject, surface, popover, 'bluesky');
    mark.style.margin = '0 0 0 6px';
    mark.style.verticalAlign = '-1px';
    header.appendChild(mark);
    registerMounted(header, subject.slug, mark);
    mountedCount += 1;
  }

  // 2. Feed posts, replies, quote posts, thread anchors, hover cards, and profile cards.
  const anchors = collectMatchingElements<HTMLAnchorElement>(BLUESKY_ANCHOR_SELECTOR, roots);
  for (const anchor of anchors) {
    if (anchor.closest(BLUESKY_POST_BODY_SELECTOR)) continue;
    if (anchor.closest(BLUESKY_NAV_SELECTOR)) continue;
    if (anchor.closest(BLUESKY_PROFILE_HEADER_SELECTOR)) continue;

    const visibleText = getVisibleText(anchor);
    if (visibleText.length === 0) continue;

    const href = anchor.getAttribute('href');
    if (!href) continue;

    const handle = extractBlueskyHandleFromHref(href, origin);
    if (!handle) continue;

    const subject = index.byBlueskyHandle.get(handle);
    if (!subject) continue;

    const flexRow = findBlueskyFlexRow(anchor);
    const profileCard = anchor.closest(BLUESKY_PROFILE_CARD_SELECTOR);

    // PostMeta renders display name and @handle as sibling links in the same row;
    // skip the @handle link when a display-name link for the same handle is present.
    if (visibleText.startsWith('@')) {
      if (
        (flexRow && hasDisplayNameAnchorForHandle(flexRow.row, handle, origin, anchor)) ||
        (profileCard && hasDisplayNameAnchorForHandle(profileCard, handle, origin, anchor)) ||
        (anchor.parentElement &&
          hasDisplayNameAnchorForHandle(anchor.parentElement, handle, origin, anchor, true))
      ) {
        continue;
      }
    }

    const scope =
      profileCard ??
      (flexRow && rowHasOnlyHandle(flexRow.row, handle, origin) ? flexRow.row : anchor);

    if (!shouldShowInlineMark(subject)) {
      clearMounted(scope);
      continue;
    }

    const existing = mountedState.get(scope);
    if (existing) {
      if (existing.slug === subject.slug && existing.mark.isConnected) {
        continue;
      }
      clearMounted(scope);
    }

    const mark = createInlineMark(subject, surface, popover, 'bluesky');

    if (flexRow) {
      // Mount outside <a> right after the display-name item and any inline ProfileBadges SVG sibling.
      let insertAfter: Element = flexRow.rowChild;
      let afterBadge = false;
      while (isBlueskyBadgeSibling(insertAfter.nextElementSibling)) {
        insertAfter = insertAfter.nextElementSibling as Element;
        afterBadge = true;
      }
      insertAfter.insertAdjacentElement('afterend', mark);
      applyBlueskyFlexMarkSpacing(
        mark,
        insertAfter,
        afterBadge || findXRightmostBadge(insertAfter) !== null,
      );
    } else {
      const parent = anchor.parentElement;
      const parentStyle = parent ? window.getComputedStyle(parent) : null;
      const anchorStyle = window.getComputedStyle(anchor);
      const canMountInlineOutside =
        parent !== null &&
        parentStyle !== null &&
        !isFlexColumn(parentStyle) &&
        (anchorStyle.display === 'inline' ||
          anchorStyle.display === 'inline-block' ||
          anchorStyle.display === 'inline-flex');

      if (canMountInlineOutside) {
        anchor.insertAdjacentElement('afterend', mark);
        mark.style.margin = '0 0 0 4px';
      } else {
        const displayRow = findBlueskyAnchorDisplayRow(anchor);
        displayRow.appendChild(mark);
        mark.style.margin = '0 0 0 4px';
      }
    }

    registerMounted(scope, subject.slug, mark);
    mountedCount += 1;
  }

  return mountedCount;
}

export function removeAllMarks(): void {
  activeMarks.forEach((mark) => mark.remove());
  activeMarks.clear();
  mountedSlugsByMark.clear();
  mountedState = new WeakMap<Element, MountedEntry>();
}
