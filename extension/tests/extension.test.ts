import { describe, expect, it } from 'bun:test';
import {
  claimSidebarLabel,
  detectSourceKind,
  extractHostLabel,
  extractYear,
  formatDateHuman,
  formatIntegerScore,
  initialsForName,
  isSafeHttpUrl,
  parseRationaleBullets,
  parseRationaleParts,
  resolveAssetUrl,
  summarizeCriteria,
} from '../src/lib/format';
import { orderedSubScores, outcomeMeta, scoreColor } from '../src/lib/score';
import {
  extractBlueskyHandleFromHref,
  extractLinkedInKeyFromHref,
  extractXHandleFromHref,
  isValidSubject,
  mergeSubjectsWithBundled,
} from '../src/lib/subjects';

describe('extension format helpers', () => {
  it('validates safe HTTP(S) URLs and rejects javascript/data protocols', () => {
    expect(isSafeHttpUrl('https://opencred.ai/elon-musk')).toBe('https://opencred.ai/elon-musk');
    expect(isSafeHttpUrl('http://example.com/a')).toBe('http://example.com/a');
    expect(isSafeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(isSafeHttpUrl('')).toBeNull();
    expect(isSafeHttpUrl(null)).toBeNull();
  });

  it('resolves avatar paths to opencred.ai and refuses any other host', () => {
    expect(resolveAssetUrl('/avatars/elon-musk.jpg')).toBe('https://opencred.ai/avatars/elon-musk.jpg');
    expect(resolveAssetUrl('https://opencred.ai/avatars/a.jpg')).toBe('https://opencred.ai/avatars/a.jpg');
    expect(resolveAssetUrl('https://cdn.example.com/a.jpg')).toBeNull();
    expect(resolveAssetUrl('//cdn.example.com/a.jpg')).toBeNull();
    expect(resolveAssetUrl('http://opencred.ai/avatars/a.jpg')).toBeNull();
    expect(resolveAssetUrl('javascript:evil()')).toBeNull();
  });

  it('formats integer scores and human dates cleanly', () => {
    expect(formatIntegerScore(57.6)).toBe('58');
    expect(formatIntegerScore(70.5)).toBe('71');
    expect(formatDateHuman('2024-12-31')).toBe('Dec 31, 2024');
    expect(formatDateHuman('2022-01')).toBe('Jan 2022');
    expect(formatDateHuman('2023')).toBe('2023');
    expect(extractYear('2024-12-31')).toBe('2024');
  });

  it('parses rationale sentences and extracts (E1)/(E2, E3) citation numbers cleanly', () => {
    const rationale =
      'The Reuters Institute 2024 Digital News Report puts weekly news use at 31% for YouTube and 10% for X (E1). DataReportal says Facebook leads at 37% (E2). Later reviews agree (E3, E4).';
    const bullets = parseRationaleBullets(rationale);
    expect(bullets.length).toBe(3);
    expect(bullets[0]?.citations).toEqual([1]);
    expect(bullets[0]?.text).not.toContain('(E1)');
    expect(bullets[1]?.citations).toEqual([2]);
    expect(bullets[2]?.citations).toEqual([3, 4]);
  });

  it('splits rationale prose into inline text and citation parts cleanly', () => {
    expect(parseRationaleParts(null)).toEqual([]);
    expect(parseRationaleParts('   ')).toEqual([]);
    expect(parseRationaleParts('Plain explanation with no tags.')).toEqual([
      { kind: 'text', text: 'Plain explanation with no tags.' },
    ]);

    const parts = parseRationaleParts(
      'Weekly news use is 31% for YouTube (E1). Later reviews agree (E2, E3).',
    );
    expect(parts).toEqual([
      { kind: 'text', text: 'Weekly news use is 31% for YouTube' },
      { kind: 'cite', nums: [1] },
      { kind: 'text', text: '. Later reviews agree' },
      { kind: 'cite', nums: [2, 3] },
      { kind: 'text', text: '.' },
    ]);
  });

  it('detects source kinds and host labels', () => {
    expect(detectSourceKind('https://x.com/elonmusk/status/1873928098087117137')).toBe('x');
    expect(detectSourceKind('https://bsky.app/profile/sama.bsky.social/post/123')).toBe('bluesky');
    expect(detectSourceKind('https://www.linkedin.com/posts/satyanadella_123')).toBe('linkedin');
    expect(detectSourceKind('https://static.nhtsa.gov/odi/rcl/2023/RCLRPT-23V085-3451.PDF')).toBe('web');
    expect(extractHostLabel('https://www.reuters.com/tech/ai')).toBe('reuters.com');
  });

  it('summarizes long resolution criteria cleanly', () => {
    const res = summarizeCriteria(
      'Judge as of 2024-12-31. True: broad credible measures (e.g. Reuters Institute, Pew) rank X first worldwide. Mostly false: X is #1 only on a narrow metric while broad global measures rank other sources ahead.',
    );
    expect(res.summary.endsWith('(e.g.')).toBe(false);
    expect(res.summary).toContain('Reuters Institute');
    expect(res.summary.length).toBeLessThanOrEqual(186);
    expect(res.full.length).toBeGreaterThan(res.summary.length);
  });

  it('strips wrapping quotes for sidebar claim labels and builds initials', () => {
    expect(
      claimSidebarLabel({
        id: 'c_1',
        type: 'factual',
        outcome: 'false',
        quote: '“X is the number 1 source of news on Earth.”',
        said_on: '2024-12-31',
        source_title: 'Post',
        source_url: 'https://x.com/elonmusk/status/1',
        judges_disagree: false,
      }),
    ).toBe('X is the number 1 source of news on Earth.');
    expect(initialsForName('Elon Musk')).toBe('EM');
    expect(initialsForName('Dario')).toBe('DA');
  });
});

describe('score, sub-score ordering, and handle matchers', () => {
  it('orders sub-scores in canonical Factual -> Promises -> Predictions order', () => {
    const ordered = orderedSubScores({
      prediction: { score: 46, n_resolved: 21, confidence: 'medium' },
      promise: { score: 53, n_resolved: 33, confidence: 'medium' },
      factual: { score: 71, n_resolved: 35, confidence: 'medium' },
      guidance: { score: 44, n_resolved: 5, confidence: 'low' },
    }, { excludeLowConfidence: true });
    expect(ordered.map((x) => x.key)).toEqual(['factual', 'promise', 'prediction']);
  });

  it('uses canonical pure neutral colors and neutral outcome wording', () => {
    expect(scoreColor(82, 'light')).toBe('#16A34A');
    expect(scoreColor(71, 'light')).toBe('#4A4A4A');
    expect(scoreColor(58, 'light')).toBe('#D97706');
    expect(outcomeMeta('false', 'light').label).toBe('Resolved false');
    expect(outcomeMeta('true', 'dark').label).toBe('Resolved true');
    expect(outcomeMeta('unresolvable', 'light').dotColor).toBe('#A3A3A3');
  });

  it('extracts handles safely across X, LinkedIn, and Bluesky', () => {
    expect(extractXHandleFromHref('/elonmusk')).toBe('elonmusk');
    expect(extractXHandleFromHref('/home')).toBeNull();
    expect(extractLinkedInKeyFromHref('https://www.linkedin.com/in/satyanadella/')).toBe('in/satyanadella');
    expect(extractBlueskyHandleFromHref('/profile/garymarcus.bsky.social')).toBe('garymarcus.bsky.social');
  });

  it('validates live API subject payloads including null said_on and rich claims', () => {
    expect(
      isValidSubject({
        slug: 'elon-musk',
        name: 'Elon Musk',
        role: 'CEO, xAI and Tesla',
        avatar: '/avatars/elon-musk.jpg',
        x_handle: 'elonmusk',
        score: 57.6,
        n_resolved: 94,
        sub_scores: { factual: { score: 70.5, n_resolved: 35 } },
        claims: [
          {
            id: 'c_1',
            type: 'factual',
            outcome: 'mostly_false',
            quote: 'Test quote',
            said_on: null,
            source_title: 'Post',
            source_url: 'https://x.com/elonmusk/status/1',
            judges_disagree: false,
            quote_verified: true,
          },
        ],
      }),
    ).toBe(true);
  });

  it('mergeSubjectsWithBundled preserves linkedin_slug and bundled claims when remote list omits them', () => {
    const merged = mergeSubjectsWithBundled([
      {
        slug: 'satya-nadella',
        name: 'Satya Nadella',
        role: 'CEO, Microsoft',
        x_handle: 'satyanadella',
        bluesky_handle: null,
        score: 85,
        n_resolved: 20,
        confidence: 'high',
        sub_scores: { factual: { score: 85, n_resolved: 20, confidence: 'high' } },
      },
    ]);
    const first = merged[0];
    expect(first).toBeDefined();
    expect(first?.score).toBe(85);
    expect(first?.linkedin_slug).toBe('satyanadella');
    expect(Array.isArray(first?.claims)).toBe(true);
    expect((first?.claims?.length ?? 0) > 0).toBe(true);
  });
});
