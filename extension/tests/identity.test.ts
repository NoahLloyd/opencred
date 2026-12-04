import { describe, expect, it } from 'bun:test';
import {
  BLUESKY_ANCHOR_SELECTOR,
  BLUESKY_PROFILE_HEADER_SELECTOR,
  resolveBlueskyAuthorAnchor,
  resolveBlueskyProfileHeader,
  resolveXContainer,
  X_CONTAINER_SELECTOR,
} from '../src/content/identity';
import { BUNDLED_SUBJECTS, buildSubjectIndex } from '../src/lib/subjects';
import type { Subject } from '../src/lib/types';
import { loadFixture, loadFixtures, parseDocument, type Fixture } from './helpers/dom';

const index = buildSubjectIndex(BUNDLED_SUBJECTS);

/** Every mark the X rules would mount on a fixture page: [element id or tag, slug]. */
function xMatches(fixture: Fixture, subjectIndex = index): Array<[string, string]> {
  const document = parseDocument(fixture.html);
  const found: Array<[string, string]> = [];
  for (const container of Array.from(document.querySelectorAll(X_CONTAINER_SELECTOR))) {
    const match = resolveXContainer(container, fixture.url.pathname, subjectIndex, fixture.url.origin);
    if (match) {
      const where = container.id || container.closest('[id]')?.id || container.tagName.toLowerCase();
      found.push([where, match.subject.slug]);
    }
  }
  return found;
}

/** Every mark the Bluesky rules would mount on a fixture page. */
function blueskyMatches(fixture: Fixture): string[] {
  const document = parseDocument(fixture.html);
  const { pathname, origin } = fixture.url;
  const found: string[] = [];
  for (const header of Array.from(document.querySelectorAll(BLUESKY_PROFILE_HEADER_SELECTOR))) {
    const subject = resolveBlueskyProfileHeader(header, pathname, index, origin);
    if (subject) found.push(subject.slug);
  }
  for (const anchor of Array.from(document.querySelectorAll(BLUESKY_ANCHOR_SELECTOR))) {
    const match = resolveBlueskyAuthorAnchor(anchor, index, origin);
    if (match) found.push(match.subject.slug);
  }
  return found;
}

const slugs = (matches: Array<[string, string]>): string[] => matches.map(([, slug]) => slug).sort();

describe('every fixture page gets exactly the marks its first line lists', () => {
  // The same files and the same expectations are run against the built extension in a real
  // browser by scripts/verify.mjs.
  for (const fixture of loadFixtures('x')) {
    it(fixture.name, () => {
      expect(slugs(xMatches(fixture))).toEqual([...fixture.expect].sort());
    });
  }
  for (const fixture of loadFixtures('bluesky')) {
    it(fixture.name, () => {
      expect(blueskyMatches(fixture).sort()).toEqual([...fixture.expect].sort());
    });
  }
});

describe('X on the logged-out site, which has no data-testid attributes', () => {
  const fixture = loadFixture('x/logged-out-profile.html');

  it('uses no data-testid at all', () => {
    expect(fixture.html.replace(/<!--[\s\S]*?-->/g, '')).not.toContain('data-testid');
  });

  it('marks the profile heading from the page URL and each post from its author link', () => {
    expect(xMatches(fixture)).toEqual([
      ['h1', 'sam-altman'],
      ['post-embeds-non-subject', 'sam-altman'],
      ['post-embeds-subject', 'sam-altman'],
      ['embedded-subject', 'elon-musk'],
    ]);
  });

  it('puts the mark beside the name link, not an avatar link that carries text', () => {
    const document = parseDocument(fixture.html);
    const post = document.getElementById('post-embeds-subject') as Element;
    const match = resolveXContainer(post, fixture.url.pathname, index, fixture.url.origin);
    expect(match?.anchor?.textContent?.trim()).toBe('Sam Altman');
  });

  it('does not mark the heading when the URL names another profile or no profile', () => {
    const at = (path: string) => xMatches({ ...fixture, url: new URL(path, fixture.url) });
    expect(at('/someoneelse').some(([where]) => where === 'h1')).toBe(false);
    expect(at('/sama/status/2128248766792618217').some(([where]) => where === 'h1')).toBe(false);
    expect(at('/search').some(([where]) => where === 'h1')).toBe(false);
    // The profile's own tabs keep the header.
    expect(at('/sama/with_replies').some(([where]) => where === 'h1')).toBe(true);
    expect(at('/SAMA').some(([where]) => where === 'h1')).toBe(true);
  });
});

describe('the three ways a record used to land on the wrong account', () => {
  it('1. a Bluesky bio or display name that mentions a subject does not mark the profile', () => {
    expect(blueskyMatches(loadFixture('bluesky/profile-bio-mention.html'))).toEqual([]);
    expect(blueskyMatches(loadFixture('bluesky/profile-name-contains-handle.html'))).toEqual([]);
    expect(blueskyMatches(loadFixture('bluesky/profile-same-name.html'))).toEqual([]);
  });

  it('2. an X profile whose name contains "@sama" is not marked as Sam Altman', () => {
    expect(xMatches(loadFixture('x/logged-in-parody-profile.html'))).toEqual([]);
    expect(xMatches(loadFixture('x/logged-out-parody-profile.html'))).toEqual([]);
  });

  it('3. an affiliation badge or a bio mention inside a name block or hover card never matches', () => {
    const timeline = xMatches(loadFixture('x/logged-in-timeline.html'));
    expect(timeline.find(([where]) => where === 'affiliation-badge')).toBeUndefined();
    expect(xMatches(loadFixture('x/logged-out-affiliation-badge.html'))).toEqual([]);

    const cards = xMatches(loadFixture('x/logged-in-hover-card.html'));
    expect(cards).toEqual([['subject-card', 'sam-altman']]);
  });
});

describe('true positives on the logged-in markup', () => {
  it('marks posts by their author link and nothing else in the timeline', () => {
    expect(xMatches(loadFixture('x/logged-in-timeline.html'))).toEqual([
      ['subject-post', 'sam-altman'],
      ['subject-reply', 'elon-musk'],
    ]);
  });

  it('marks the profile header from the URL, and the post below it', () => {
    expect(xMatches(loadFixture('x/logged-in-profile.html'))).toEqual([
      ['header', 'sam-altman'],
      ['post', 'sam-altman'],
    ]);
  });
});

describe('a handle two subjects claim', () => {
  it('matches neither of them', () => {
    const base = BUNDLED_SUBJECTS.find((s) => s.slug === 'sam-altman') as Subject;
    const clash: Subject = { ...base, slug: 'someone-else', name: 'Someone Else', x_handle: '@SAMA' };
    const ambiguous = buildSubjectIndex([...BUNDLED_SUBJECTS, clash]);
    expect(ambiguous.byXHandle.has('sama')).toBe(false);
    expect(ambiguous.bySlug.has('someone-else')).toBe(true);

    const matches = xMatches(loadFixture('x/logged-out-profile.html'), ambiguous);
    expect(matches).toEqual([['embedded-subject', 'elon-musk']]);
  });
});
