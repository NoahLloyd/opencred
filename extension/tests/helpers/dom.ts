/**
 * A DOM for the fixture tests, without adding a dependency.
 *
 * WXT already depends on linkedom, so it is installed; it is loaded from WXT's own location
 * instead of being declared again. linkedom parses HTML and implements the selector and tree APIs
 * the identity rules use (querySelectorAll, closest, matches, childNodes). It has no layout or
 * computed style, which is why those rules use none.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const requireFromWxt = createRequire(import.meta.resolve('wxt'));
const { parseHTML } = requireFromWxt('linkedom') as {
  parseHTML: (html: string) => { document: Document };
};

export const FIXTURE_DIR = join(import.meta.dir, '..', 'fixtures');

export interface Fixture {
  /** Path of the file under tests/fixtures, for example "x/logged-out-profile.html". */
  name: string;
  /** The address the page is served at; the profile-header rules read its path. */
  url: URL;
  /** The slugs of the marks the page must end up with (order does not matter). */
  expect: string[];
  html: string;
}

const META_RE = /^<!-- fixture (\{.*?\}) -->/;

export function parseFixture(name: string, html: string): Fixture {
  const match = html.match(META_RE);
  if (!match?.[1]) throw new Error(`${name}: first line must be <!-- fixture {...} -->`);
  const meta = JSON.parse(match[1]) as { url: string; expect: string[] };
  return { name, url: new URL(meta.url), expect: meta.expect, html };
}

export function loadFixtures(platform: 'x' | 'bluesky'): Fixture[] {
  const dir = join(FIXTURE_DIR, platform);
  return readdirSync(dir)
    .filter((file) => file.endsWith('.html'))
    .sort()
    .map((file) => parseFixture(`${platform}/${file}`, readFileSync(join(dir, file), 'utf8')));
}

export function loadFixture(name: string): Fixture {
  return parseFixture(name, readFileSync(join(FIXTURE_DIR, name), 'utf8'));
}

export function parseDocument(html: string): Document {
  return parseHTML(`<!doctype html><html><body>${html}</body></html>`).document;
}
