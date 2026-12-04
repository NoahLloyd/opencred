/**
 * Guards that keep the code and its disclosures the same thing. The privacy policy
 * (web/src/app/privacy/page.tsx) and the Chrome Web Store notes (docs/chrome-web-store.md) say
 * which requests the extension makes and which storage keys it writes; these tests fail if the
 * code starts doing something those pages do not say.
 */
import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  ALL_STORAGE_KEYS,
  saveSettings,
  saveSubjectsCache,
  setLastFailedAttemptAt,
} from '../src/lib/storage';
import { BUNDLED_SUBJECTS } from '../src/lib/subjects';

const EXTENSION_DIR = join(import.meta.dir, '..');
const REPO_DIR = join(EXTENSION_DIR, '..');

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(ts|tsx|html|css)$/.test(entry)) out.push(path);
  }
  return out;
}

const SOURCES = [...sourceFiles(join(EXTENSION_DIR, 'src')), ...sourceFiles(join(EXTENSION_DIR, 'entrypoints'))].map(
  (path) => ({ name: relative(EXTENSION_DIR, path), text: readFileSync(path, 'utf8') }),
);

describe('network requests', () => {
  it('are made only by the background service worker', () => {
    const callers = SOURCES.filter((file) => /\bfetch\s*\(/.test(file.text)).map((file) => file.name);
    expect(callers).toEqual(['entrypoints/background.ts']);
  });

  it('go only to the two opencred.ai API addresses, without cookies or a referrer', () => {
    const background = SOURCES.find((file) => file.name === 'entrypoints/background.ts')!.text;
    const calls = background.match(/\bfetch\s*\(([^,]+),/g) ?? [];
    expect(calls.map((call) => call.replace(/\s+/g, ' '))).toEqual([
      'fetch(REMOTE_SUBJECTS_URL,',
      'fetch(`${REMOTE_SUBJECTS_URL}/${encodeURIComponent(slug)}`,',
    ]);
    expect(background).toContain("const REMOTE_SUBJECTS_URL = 'https://opencred.ai/api/subjects';");
    expect(background).toContain("credentials: 'omit'");
    expect(background).toContain("referrerPolicy: 'no-referrer'");
    expect((background.match(/\.\.\.REQUEST_OPTIONS/g) ?? []).length).toBe(2);
  });

  it('use no other way of reaching a server', () => {
    const other =
      /XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|new Image\s*\(|@import|@font-face|url\s*\(/;
    expect(SOURCES.filter((file) => other.test(file.text)).map((file) => file.name)).toEqual([]);
  });

  it('name no host other than opencred.ai and the four sites the extension runs on', () => {
    const allowed = new Set([
      'https://opencred.ai',
      'https://x.com',
      'https://twitter.com',
      'https://www.linkedin.com',
      'https://bsky.app',
      'http://www.w3.org', // the SVG namespace, never requested
    ]);
    const found = new Set<string>();
    for (const file of SOURCES) {
      for (const match of file.text.match(/https?:\/\/[A-Za-z0-9.-]+/g) ?? []) found.add(match);
    }
    expect([...found].filter((origin) => !allowed.has(origin))).toEqual([]);
  });

  it('loads images only through resolveAssetUrl, which allows opencred.ai alone', () => {
    const setters = SOURCES.filter((file) => /\.src\s*=|<img\s|createElement\(\s*['"]img['"]/.test(file.text)).map((file) => file.name);
    expect(setters).toEqual(['src/content/deep-view.ts']);
    const deepView = SOURCES.find((file) => file.name === 'src/content/deep-view.ts')!.text;
    expect((deepView.match(/\.src\s*=/g) ?? []).length).toBe(1);
    expect(deepView).toContain('const src = resolveAssetUrl(subject.avatar);');
  });
});

describe('permissions', () => {
  it('asks for storage and nothing else, and for no host permission', () => {
    const config = readFileSync(join(EXTENSION_DIR, 'wxt.config.ts'), 'utf8');
    expect(config).toContain("permissions: ['storage'],");
    expect(config).not.toMatch(/^\s*host_permissions\s*:/m);
    expect(config).not.toMatch(/optional_permissions|optional_host_permissions|web_accessible_resources/);
  });

  it('runs its content script only on the four listed sites', () => {
    const content = SOURCES.find((file) => file.name === 'entrypoints/content.ts')!.text;
    const block = content.match(/matches:\s*\[([^\]]*)\]/)?.[1] ?? '';
    expect(block.match(/'[^']+'/g)).toEqual([
      "'https://x.com/*'",
      "'https://twitter.com/*'",
      "'https://www.linkedin.com/*'",
      "'https://bsky.app/*'",
    ]);
  });
});

describe('storage', () => {
  it('writes only the keys in ALL_STORAGE_KEYS', async () => {
    const written = new Set<string>();
    const store: Record<string, unknown> = {};
    const g = globalThis as unknown as { browser?: unknown };
    const previous = g.browser;
    g.browser = {
      storage: {
        local: {
          async get(keys: string | string[]) {
            const list = Array.isArray(keys) ? keys : [keys];
            return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, store[k]]));
          },
          async set(items: Record<string, unknown>) {
            for (const key of Object.keys(items)) written.add(key);
            Object.assign(store, items);
          },
        },
      },
    };
    try {
      await saveSettings({ enabledX: false });
      await saveSubjectsCache(BUNDLED_SUBJECTS.slice(0, 2));
      await setLastFailedAttemptAt(123);
    } finally {
      g.browser = previous;
    }
    expect([...written].sort()).toEqual([...ALL_STORAGE_KEYS].sort());
  });

  it('is the only place that writes to chrome.storage, and uses no other browser storage', () => {
    const writers = SOURCES.filter((file) => /\.local\.set\s*\(|\.local\.remove\s*\(|\.local\.clear\s*\(/.test(file.text)).map(
      (file) => file.name,
    );
    expect(writers).toEqual(['src/lib/storage.ts']);
    const other = /localStorage|sessionStorage|indexedDB|document\.cookie|storage\.sync|storage\.session|storage\.managed/;
    expect(SOURCES.filter((file) => other.test(file.text)).map((file) => file.name)).toEqual([]);
  });

  it('has every key listed in the privacy policy and in the Chrome Web Store notes', () => {
    const privacy = readFileSync(join(REPO_DIR, 'web/src/app/privacy/page.tsx'), 'utf8');
    const storeNotes = readFileSync(join(REPO_DIR, 'docs/chrome-web-store.md'), 'utf8');
    for (const key of ALL_STORAGE_KEYS) {
      expect(privacy).toContain(key);
      expect(storeNotes).toContain(key);
    }
    // The website's own cookies, read from the code that sets them. The privacy policy lists every one.
    const siteCookies = ['web/src/lib/contributions/github-sign-in.ts', 'web/src/lib/contributions/web-session.ts'].flatMap(
      (file) => readFileSync(join(REPO_DIR, file), 'utf8').match(/(?<=")opencred_[a-z_]+(?=")/g) ?? [],
    );
    expect(siteCookies).toContain('opencred_session');
    for (const cookie of siteCookies) expect(privacy).toContain(cookie);
    // And neither page names a key or cookie the code does not write.
    for (const text of [privacy, storeNotes]) {
      const named = new Set(text.match(/\bopencred_[a-z_]+\b/g) ?? []);
      for (const cookie of siteCookies) named.delete(cookie);
      expect([...named].filter((key) => !ALL_STORAGE_KEYS.includes(key))).toEqual([]);
    }
  });
});
