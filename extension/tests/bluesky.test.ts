import { describe, expect, it } from 'bun:test';
import {
  BUNDLED_SUBJECTS,
  buildSubjectIndex,
  extractBlueskyHandleFromHref,
  isValidSubject,
  validSubjectsFrom,
  normalizeBlueskyHandle,
} from '../src/lib/subjects';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, STORAGE_KEYS } from '../src/lib/storage';

describe('normalizeBlueskyHandle', () => {
  it('strips leading @, trims whitespace, and lowercases', () => {
    expect(normalizeBlueskyHandle('@GaryMarcus.bsky.social')).toBe('garymarcus.bsky.social');
    expect(normalizeBlueskyHandle('  @@Yann-LeCun.BSKY.SOCIAL  ')).toBe('yann-lecun.bsky.social');
    expect(normalizeBlueskyHandle('nytimes.com')).toBe('nytimes.com');
  });
});

describe('extractBlueskyHandleFromHref', () => {
  it('accepts valid bsky.app and custom-domain root profile links', () => {
    expect(extractBlueskyHandleFromHref('https://bsky.app/profile/garymarcus.bsky.social')).toBe(
      'garymarcus.bsky.social',
    );
    expect(extractBlueskyHandleFromHref('https://www.bsky.app/profile/yann-lecun.bsky.social/')).toBe(
      'yann-lecun.bsky.social',
    );
    expect(extractBlueskyHandleFromHref('/profile/BillGates.bsky.social')).toBe(
      'billgates.bsky.social',
    );
    expect(extractBlueskyHandleFromHref('/profile/@natesilver.bsky.social')).toBe(
      'natesilver.bsky.social',
    );
    expect(extractBlueskyHandleFromHref('/profile/%40rodneyabrooks.bsky.social')).toBe(
      'rodneyabrooks.bsky.social',
    );
    expect(extractBlueskyHandleFromHref('https://bsky.app/profile/nytimes.com')).toBe(
      'nytimes.com',
    );
    expect(extractBlueskyHandleFromHref('https://bsky.app/profile/news.example.co.uk/?ref=1')).toBe(
      'news.example.co.uk',
    );
  });

  it('rejects post, follower, feed, and list subpaths', () => {
    expect(
      extractBlueskyHandleFromHref(
        'https://bsky.app/profile/garymarcus.bsky.social/post/3lbxyz123',
      ),
    ).toBeNull();
    expect(
      extractBlueskyHandleFromHref('/profile/garymarcus.bsky.social/followers'),
    ).toBeNull();
    expect(
      extractBlueskyHandleFromHref('/profile/garymarcus.bsky.social/follows'),
    ).toBeNull();
    expect(
      extractBlueskyHandleFromHref('/profile/garymarcus.bsky.social/feed/ai'),
    ).toBeNull();
    expect(
      extractBlueskyHandleFromHref('/profile/garymarcus.bsky.social/lists/123'),
    ).toBeNull();
  });

  it('rejects DIDs, non-bsky domains, and malformed handles', () => {
    expect(
      extractBlueskyHandleFromHref('https://bsky.app/profile/did:plc:ewvi7nxzyoun6zhxrhs64oiz'),
    ).toBeNull();
    expect(
      extractBlueskyHandleFromHref('https://bsky.app/profile/did:web:example.com'),
    ).toBeNull();
    expect(
      extractBlueskyHandleFromHref('https://x.com/profile/garymarcus.bsky.social'),
    ).toBeNull();
    expect(
      extractBlueskyHandleFromHref('https://evilbsky.app/profile/garymarcus.bsky.social'),
    ).toBeNull();
    expect(extractBlueskyHandleFromHref('https://bsky.app/profile/nodot')).toBeNull();
    expect(extractBlueskyHandleFromHref('https://bsky.app/profile/-bad.bsky.social')).toBeNull();
    expect(extractBlueskyHandleFromHref('https://bsky.app/profile/bad-.bsky.social')).toBeNull();
    expect(extractBlueskyHandleFromHref('https://bsky.app/profile/a..b.social')).toBeNull();
    expect(extractBlueskyHandleFromHref('https://bsky.app/search?q=test')).toBeNull();
  });
});

describe('buildSubjectIndex and subject validation with Bluesky handles', () => {
  it('indexes exactly the 5 confirmed bundled Bluesky handles', () => {
    const index = buildSubjectIndex(BUNDLED_SUBJECTS);
    expect(index.byBlueskyHandle.size).toBe(5);
    expect(index.byBlueskyHandle.get('garymarcus.bsky.social')?.slug).toBe('gary-marcus');
    expect(index.byBlueskyHandle.get('billgates.bsky.social')?.slug).toBe('bill-gates');
    expect(index.byBlueskyHandle.get('yann-lecun.bsky.social')?.slug).toBe('yann-lecun');
    expect(index.byBlueskyHandle.get('rodneyabrooks.bsky.social')?.slug).toBe('rodney-brooks');
    expect(index.byBlueskyHandle.get('natesilver.bsky.social')?.slug).toBe('nate-silver');
  });

  it('validates optional nullable bluesky_handle in subject lists', () => {
    expect(validSubjectsFrom(BUNDLED_SUBJECTS).length).toBe(BUNDLED_SUBJECTS.length);
    const sample = BUNDLED_SUBJECTS[0]!;
    const { bluesky_handle: _omitted, ...withoutBluesky } = sample;
    expect(isValidSubject(withoutBluesky)).toBe(true);
    expect(isValidSubject({ ...sample, bluesky_handle: null })).toBe(true);
    expect(isValidSubject({ ...sample, bluesky_handle: 'example.bsky.social' })).toBe(true);
    expect(isValidSubject({ ...sample, bluesky_handle: 42 })).toBe(false);
  });
});

describe('storage settings upgrade for enabledBluesky', () => {
  it('defaults enabledBluesky to true when upgrading older stored settings and persists updates', async () => {
    const store: Record<string, unknown> = {
      [STORAGE_KEYS.settings]: { enabledX: false, enabledLinkedIn: true },
      enabledX: false,
      enabledLinkedIn: true,
    };
    const g = globalThis as unknown as {
      browser?: {
        storage?: {
          local: {
            get: (keys: string | string[]) => Promise<Record<string, unknown>>;
            set: (items: Record<string, unknown>) => Promise<void>;
          };
        };
      };
    };
    const prevBrowser = g.browser;
    g.browser = {
      storage: {
        local: {
          async get(keys: string | string[]) {
            const list = Array.isArray(keys) ? keys : [keys];
            return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, store[k]]));
          },
          async set(items: Record<string, unknown>) {
            Object.assign(store, items);
          },
        },
      },
    };
    try {
      expect(DEFAULT_SETTINGS.enabledBluesky).toBe(true);
      const loaded = await loadSettings();
      expect(loaded).toEqual({
        enabledX: false,
        enabledLinkedIn: true,
        enabledBluesky: true,
      });

      const saved = await saveSettings({ enabledBluesky: false });
      expect(saved).toEqual({
        enabledX: false,
        enabledLinkedIn: true,
        enabledBluesky: false,
      });
      expect(await loadSettings()).toEqual(saved);
    } finally {
      g.browser = prevBrowser;
    }
  });
});
