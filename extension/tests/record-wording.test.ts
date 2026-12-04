import { describe, expect, it } from 'bun:test';
import { judgesLabel } from '../src/lib/format';
import {
  normalizeConfidence,
  orderedSubScores,
  outcomeMeta,
  scoreDisplay,
  shouldShowInlineMark,
} from '../src/lib/score';
import {
  BUNDLED_SUBJECTS,
  buildSubjectIndex,
  mergeSubjectsWithBundled,
  parseSubject,
  validSubjectsFrom,
} from '../src/lib/subjects';
import type { Subject } from '../src/lib/types';

const sample = BUNDLED_SUBJECTS.find((s) => s.slug === 'sam-altman') as Subject;

describe('what is shown in place of a score', () => {
  it('shows "Insufficient record", not a number, when the API says so', () => {
    const display = scoreDisplay({ score: 61.2, confidence: 'low', insufficient_record: true });
    expect(display).toEqual({ kind: 'insufficient', label: 'Insufficient record' });
    // Even if the record also claims high confidence.
    expect(scoreDisplay({ score: 61.2, confidence: 'high', insufficient_record: true }).kind).toBe(
      'insufficient',
    );
    expect(shouldShowInlineMark({ score: 61.2, confidence: 'high', insufficient_record: true })).toBe(
      false,
    );
  });

  it('treats a missing or unrecognised confidence as not stated, never as high', () => {
    expect(normalizeConfidence(undefined)).toBe('unstated');
    expect(normalizeConfidence(null)).toBe('unstated');
    expect(normalizeConfidence('')).toBe('unstated');
    expect(normalizeConfidence('very high')).toBe('unstated');
    expect(normalizeConfidence(' High ')).toBe('high');
    expect(scoreDisplay({ score: 80 })).toEqual({ kind: 'unstated', label: 'Confidence not stated' });
    expect(shouldShowInlineMark({ score: 80 })).toBe(false);
  });

  it('shows a number only for high or medium confidence', () => {
    expect(scoreDisplay({ score: 82.97, confidence: 'high' })).toEqual({
      kind: 'score',
      confidence: 'high',
      text: '83',
    });
    expect(scoreDisplay({ score: 70.5, confidence: 'medium' }).kind).toBe('score');
    expect(scoreDisplay({ score: 66.7, confidence: 'low' })).toEqual({
      kind: 'low',
      label: 'Low confidence',
    });
  });

  it('lists a sub-score only when it states high or medium confidence', () => {
    const ordered = orderedSubScores(
      {
        factual: { score: 71, n_resolved: 35, confidence: 'high' },
        promise: { score: 53, n_resolved: 33 },
        prediction: 46,
        guidance: { score: 44, n_resolved: 5, confidence: 'low' },
      },
      { excludeLowConfidence: true },
    );
    expect(ordered.map((item) => item.key)).toEqual(['factual']);
  });
});

describe('claim outcomes', () => {
  it('labels an outcome this version does not know as unknown, not as "Mixed"', () => {
    expect(outcomeMeta('partially_true', 'light').label).toBe('Unknown outcome');
    expect(outcomeMeta('', 'dark').label).toBe('Unknown outcome');
    expect(outcomeMeta(undefined as unknown as string, 'dark').label).toBe('Unknown outcome');
    expect(outcomeMeta('mixed', 'light').label).toBe('Mixed');
    expect(outcomeMeta('unresolvable', 'light').label).toBe('Unresolvable');
    expect(outcomeMeta('false', 'light').label).toBe('Resolved false');
  });
});

describe('what is said about agreement on a claim', () => {
  const imported = { verdicts: 1, model_families: [], source: 'etak_import', text: '1 verdict' };

  it('never says "agreed" for a claim with a single verdict', () => {
    expect(judgesLabel({ judges_disagree: false, checked: imported })).toBe('1 verdict');
    expect(judgesLabel({ judges_disagree: null, checked: imported })).toBe('1 verdict');
  });

  it('says nothing when the record does not say how many verdicts there were', () => {
    expect(judgesLabel({ judges_disagree: false })).toBe('');
    expect(judgesLabel({ judges_disagree: false, checked: null })).toBe('');
  });

  it('states agreement only for two or more verdicts that the record says did not disagree', () => {
    const three = { ...imported, verdicts: 3 };
    expect(judgesLabel({ judges_disagree: false, checked: three })).toBe('3 verdicts agreed');
    expect(judgesLabel({ judges_disagree: null, checked: three })).toBe('3 verdicts');
    expect(judgesLabel({ judges_disagree: true, checked: three })).toBe('Judges disagreed');
    expect(judgesLabel({ judges_disagree: true, checked: imported })).toBe('Judges disagreed');
  });
});

describe('the subject list from the API', () => {
  it('skips an invalid entry and keeps the rest', () => {
    const list = [sample, { slug: 'broken' }, null, 'text', { ...sample, slug: 'second', score: 'n/a' }];
    expect(validSubjectsFrom(list).map((s) => s.slug)).toEqual(['sam-altman']);
    expect(validSubjectsFrom({ subjects: [] })).toEqual([]);
    expect(validSubjectsFrom(undefined)).toEqual([]);
  });

  it('keeps a subject whose confidence is a value this version does not know', () => {
    const [kept] = validSubjectsFrom([{ ...sample, confidence: 'very high' }]);
    expect(kept?.slug).toBe('sam-altman');
    expect(scoreDisplay(kept as Subject).kind).toBe('unstated');
  });

  it('keeps an insufficient record that carries no score, and never shows a number for it', () => {
    const subject = parseSubject({
      slug: 'new-person',
      name: 'New Person',
      role: '',
      x_handle: 'newperson',
      score: null,
      interval_80: null,
      confidence: 'low',
      insufficient_record: true,
      n_resolved: 2,
      sub_scores: {},
    });
    expect(subject?.slug).toBe('new-person');
    expect(scoreDisplay(subject as Subject)).toEqual({
      kind: 'insufficient',
      label: 'Insufficient record',
    });
    // Without the flag a missing score is simply invalid.
    expect(parseSubject({ ...sample, score: null })).toBeNull();
  });

  it('takes linkedin_slug and newly added people from the API when it carries them', () => {
    const merged = mergeSubjectsWithBundled([
      { ...sample, linkedin_slug: 'a-new-linkedin-slug', claims: undefined },
      {
        slug: 'new-person',
        name: 'New Person',
        role: 'Analyst',
        x_handle: 'newperson',
        linkedin_slug: 'new-person-123',
        bluesky_handle: 'newperson.bsky.social',
        score: 70,
        confidence: 'high',
        n_resolved: 12,
        sub_scores: {},
      },
    ]);
    expect(merged.map((s) => s.slug)).toEqual(['sam-altman', 'new-person']);
    expect(merged[0]?.linkedin_slug).toBe('a-new-linkedin-slug');

    const index = buildSubjectIndex(merged);
    expect(index.byLinkedInKey.get('in/a-new-linkedin-slug')?.slug).toBe('sam-altman');
    expect(index.byLinkedInKey.get('in/new-person-123')?.slug).toBe('new-person');
    expect(index.byXHandle.get('newperson')?.slug).toBe('new-person');
    expect(index.byBlueskyHandle.get('newperson.bsky.social')?.slug).toBe('new-person');
    // People the API no longer lists are gone.
    expect(index.bySlug.has('elon-musk')).toBe(false);
  });

  it('falls back to the bundled linkedin_slug only when the API omits the field', () => {
    const { linkedin_slug: _omitted, ...withoutSlug } = sample;
    const [omitted] = mergeSubjectsWithBundled([withoutSlug as Subject]);
    expect(omitted?.linkedin_slug).toBe(sample.linkedin_slug);
    // An explicit null from the API means "no LinkedIn profile" and is respected.
    const [cleared] = mergeSubjectsWithBundled([{ ...sample, linkedin_slug: null }]);
    expect(cleared?.linkedin_slug).toBeNull();
  });

  it('takes what the record says about the score from the API only', () => {
    const { confidence: _c, interval_80: _i, ...bare } = sample;
    const [merged] = mergeSubjectsWithBundled([bare as Subject]);
    expect(merged?.confidence).toBeUndefined();
    expect(scoreDisplay(merged as Subject).kind).toBe('unstated');

    const [insufficient] = mergeSubjectsWithBundled([{ ...sample, insufficient_record: true }]);
    expect(scoreDisplay(insufficient as Subject).kind).toBe('insufficient');
  });
});
