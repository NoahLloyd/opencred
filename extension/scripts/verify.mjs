#!/usr/bin/env node
/**
 * Runs the built extension in headless Chromium and checks what a person would see.
 *
 *   bun run build                        (in extension/)
 *   node scripts/verify.mjs              fixtures only; no request leaves the machine
 *   node scripts/verify.mjs --live       also the live opencred.ai API, bsky.app and x.com
 *   node scripts/verify.mjs --screenshots  also writes the store screenshots and promo tiles to store-assets/
 *   node scripts/verify.mjs --screenshots --records <dir>  with full records saved from the API
 *
 * Playwright is not a dependency of this repo. Install it anywhere and point NODE_PATH at it:
 *   NODE_PATH=/path/to/node_modules node scripts/verify.mjs
 *
 * The fixture pages are the files in tests/fixtures, the same ones `bun test` runs the matching
 * rules against. Each is served at the address on its first line, with the real content script
 * running on it, and must end up with exactly the marks that line lists.
 *
 * The inspector and Deep View live in closed shadow roots. They are read through the content
 * script's own JavaScript world (chrome.dom.openOrClosedShadowRoot), reached over the DevTools
 * protocol; nothing is added to the extension for testing.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXTENSION_DIR = path.join(HERE, '..');
const BUILD_DIR = path.join(EXTENSION_DIR, '.output', 'chrome-mv3');
const FIXTURE_DIR = path.join(EXTENSION_DIR, 'tests', 'fixtures');
const STORE_DIR = path.join(EXTENSION_DIR, 'store-assets');
const LIVE = process.argv.includes('--live');
const SCREENSHOTS = process.argv.includes('--screenshots');
// --records <dir>: full records for the screenshots, one <slug>.json per person as served by
// https://opencred.ai/api/subjects/<slug>. Without it Deep View shows the bundled summaries.
const RECORDS_DIR = process.argv.includes('--records') ? process.argv[process.argv.indexOf('--records') + 1] : null;

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('Playwright was not found. Install it and set NODE_PATH to its node_modules folder.');
  process.exit(2);
}
if (!fs.existsSync(path.join(BUILD_DIR, 'manifest.json'))) {
  console.error(`No build at ${BUILD_DIR}. Run "bun run build" in extension/ first.`);
  process.exit(2);
}

// ------------------------------------------------------------------ reporting

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `\n      ${detail}` : ''}`);
}
function note(text) {
  console.log(`NOTE  ${text}`);
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ------------------------------------------------------------------- fixtures

function loadFixtures(platform) {
  const dir = path.join(FIXTURE_DIR, platform);
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.html'))
    .sort()
    .map((file) => {
      const html = fs.readFileSync(path.join(dir, file), 'utf8');
      const meta = JSON.parse(html.match(/^<!-- fixture (\{.*?\}) -->/)[1]);
      return { name: `${platform}/${file}`, url: meta.url, expect: meta.expect, html };
    });
}

// Enough layout for the marks to be mounted the way they are on the real sites.
const FIXTURE_CSS = `
  body { font: 15px/1.35 system-ui, sans-serif; background: #fff; color: #0f1419; margin: 24px; }
  a { color: inherit; text-decoration: none; }
  article, [data-testid^="feedItem"] { border-bottom: 1px solid #e6e6e6; padding: 12px 0; }
  .row { display: flex; flex-direction: row; align-items: center; gap: 4px; }
  .col { display: flex; flex-direction: column; }
  .name-group { display: inline-flex; align-items: center; gap: 4px; font-weight: 700; }
  .badges { display: inline-flex; align-items: center; gap: 2px; }
  h1 { font-size: 20px; margin: 0; }
  img, svg { width: 16px; height: 16px; background: #d0d0d0; border-radius: 3px; }
`;

function pageHtml(body, css = FIXTURE_CSS) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>fixture</title><style>${css}</style></head><body>${body}</body></html>`;
}

const SITE_HOSTS = new Set(['x.com', 'twitter.com', 'www.linkedin.com', 'bsky.app']);

// ------------------------------------------------------------ the mocked API

const bundled = JSON.parse(fs.readFileSync(path.join(EXTENSION_DIR, 'src', 'data', 'subjects.json'), 'utf8'));
const BUNDLED = Array.isArray(bundled) ? bundled : bundled.subjects;
const bundledBySlug = Object.fromEntries(BUNDLED.map((s) => [s.slug, s]));

const checked = (verdicts) => ({ verdicts, model_families: [], source: 'fixture', text: `${verdicts} verdicts` });
const claim = (id, extra) => ({
  id,
  type: 'factual',
  outcome: 'true',
  proposition: `Fixture proposition ${id}.`,
  quote: `Fixture quote ${id}.`,
  said_on: '2024-03-18',
  source_title: 'Fixture source',
  source_url: 'https://example.org/source',
  judges_disagree: false,
  checked: checked(1),
  ...extra,
});

/** Detail records that exercise every state Deep View has to word honestly. */
const DETAILS = {
  // The list says this record has a score; the detail says the record is insufficient.
  'sam-altman': {
    ...bundledBySlug['sam-altman'],
    avatar: '/avatars/sam-altman.jpg',
    score: null,
    interval_80: null,
    confidence: 'low',
    insufficient_record: true,
    n_resolved: 3,
    sub_scores: {},
    claims: [
      claim('one-verdict', {}),
      claim('three-verdicts', {
        checked: checked(3),
        evidence: [
          { title: 'First source', url: 'https://example.org/e1', snippet: 'First.' },
          { title: 'Second source', url: 'https://example.org/e2', snippet: 'Second.' },
        ],
        rationale: 'Supported by the first source (E1). Also by the second (E2).',
      }),
      claim('unknown-outcome', { outcome: 'partially_true' }),
      claim('no-type', { type: null, checked: null, judges_disagree: null }),
      claim('disagreed', { judges_disagree: true, disagreement_note: 'One judge resolved false.' }),
    ],
  },
  // A scored record, with enough claims to exercise sidebar list scrolling.
  'elon-musk': {
    ...bundledBySlug['elon-musk'],
    claims: Array.from({ length: 24 }, (_, i) =>
      claim(`elon-claim-${i + 1}`, {
        quote: `Fixture Elon claim ${i + 1} with enough words to fill a sidebar row.`,
        proposition: `Fixture Elon proposition ${i + 1}.`,
      }),
    ),
  },
};

async function mockApi(worker, { list = null } = {}) {
  await worker.evaluate(
    ({ details, list }) => {
      globalThis.__realFetch ??= globalThis.fetch;
      globalThis.__requests ??= [];
      globalThis.fetch = async (input) => {
        const url = String(input?.url ?? input);
        globalThis.__requests.push(url);
        const json = (body, status = 200) =>
          new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
        const detail = url.match(/^https:\/\/opencred\.ai\/api\/subjects\/([a-z0-9-]+)$/);
        if (detail) return details[detail[1]] ? json(details[detail[1]]) : json({ error: 'not found' }, 404);
        if (url === 'https://opencred.ai/api/subjects') {
          return list ? json({ subjects: list }) : json({ error: 'unavailable' }, 503);
        }
        return json({ error: 'unexpected request' }, 404);
      };
    },
    { details: DETAILS, list },
  );
}

async function unmockApi(worker) {
  await worker.evaluate(() => {
    if (globalThis.__realFetch) globalThis.fetch = globalThis.__realFetch;
  });
}

const clearStorage = (worker) => worker.evaluate(() => chrome.storage.local.clear());
const readStorage = (worker) => worker.evaluate(() => chrome.storage.local.get(null));

// ------------------------------------------- the content script's own world

const PRELUDE = `
  const shadowOf = (el) => (el ? chrome.dom.openOrClosedShadowRoot(el) : null);
  const overlay = () => shadowOf(document.querySelector('[data-opencred-overlay]'));
  const deep = () => shadowOf(document.querySelector('[data-opencred-deep-view]'));
  const inspector = () => {
    const root = overlay();
    const wrap = root?.querySelector('.oc-inspector-wrap');
    if (!wrap || wrap.style.display === 'none') return null;
    return { open: wrap.getAttribute('data-open'), text: wrap.innerText, focus: root.activeElement?.className ?? null };
  };
  const deepView = () => {
    const root = deep();
    const backdrop = root?.querySelector('.oc-backdrop');
    if (!backdrop || backdrop.style.display === 'none') return null;
    const win = root.querySelector('.oc-window');
    return {
      label: win.getAttribute('aria-label'),
      text: win.innerText,
      claimBody: root.querySelector('.oc-canvas-stack')?.innerText ?? null,
      focus: root.activeElement ? root.activeElement.getAttribute('data-oc-focus') ?? root.activeElement.className : null,
      selected: root.querySelector('[data-oc-claim-id][aria-selected="true"]')?.getAttribute('data-oc-claim-id') ?? null,
      claims: [...root.querySelectorAll('[data-oc-claim-id]')].map((el) => el.getAttribute('data-oc-claim-id')),
    };
  };
`;

/** Evaluates an expression in the content script's isolated world of the page's main frame. */
async function inContentScript(page, expression) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const contexts = [];
    cdp.on('Runtime.executionContextCreated', (event) => contexts.push(event.context));
    await cdp.send('Runtime.enable');
    const { frameTree } = await cdp.send('Page.getFrameTree');
    const world = contexts.find(
      (c) =>
        c.auxData?.type === 'isolated' &&
        c.auxData?.frameId === frameTree.frame.id &&
        String(c.origin).startsWith('chrome-extension://'),
    );
    if (!world) throw new Error('the content script is not running on this page');
    const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', {
      contextId: world.id,
      expression: `(() => { ${PRELUDE}\n return (${expression}); })()`,
      returnByValue: true,
      awaitPromise: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  } finally {
    await cdp.detach().catch(() => {});
  }
}

const marksOn = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('span[data-opencred-mark="1"]')].map((mark) => ({
      slug: mark.getAttribute('data-opencred-slug'),
      // The nearest thing a reader would call "where": a post, a header or a card.
      where:
        mark.closest('[id]')?.id ||
        mark.closest('article, h1, [data-testid]')?.getAttribute('data-testid') ||
        mark.closest('article, h1')?.tagName.toLowerCase() ||
        '?',
    })),
  );

const activeIs = (page, selector) =>
  page.evaluate((sel) => Boolean(document.activeElement?.matches(sel)), selector);

/** Presses Tab until a mark has keyboard focus. */
async function tabToMark(page, limit = 80) {
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press('Tab');
    if (await activeIs(page, 'span[data-opencred-mark="1"]')) return true;
  }
  return false;
}

// ----------------------------------------------------------------------- run

const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opencred-verify-'));
const context = await chromium.launchPersistentContext(profileDir, {
  channel: 'chromium',
  headless: true,
  viewport: { width: 1280, height: 800 },
  // Playwright turns the back/forward cache off; the extension has to survive a restore from it.
  ignoreDefaultArgs: ['--disable-back-forward-cache'],
  args: [`--disable-extensions-except=${BUILD_DIR}`, `--load-extension=${BUILD_DIR}`],
});

const served = new Map(); // address -> html
const pageRequests = []; // requests the pages made beyond their own document
const workerNetwork = []; // requests the service worker made before its fetch was replaced
await context.route('**/*', async (route) => {
  const request = route.request();
  const url = new URL(request.url());
  if (url.protocol === 'chrome-extension:') return route.continue();
  if (request.serviceWorker()) {
    // The list refresh the worker starts on install, before mockApi() below takes over.
    workerNetwork.push(request.url());
    return LIVE ? route.continue() : route.abort();
  }
  const key = url.origin + url.pathname;
  if (request.isNavigationRequest() && served.has(key)) {
    return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: served.get(key) });
  }
  if (served.size > 0 && SITE_HOSTS.has(url.hostname) && !LIVE_PAGE.active) return route.abort();
  if (!SITE_HOSTS.has(url.hostname)) {
    pageRequests.push({ url: request.url(), referer: request.headers().referer ?? null });
  }
  if (LIVE_PAGE.active || LIVE) return route.continue();
  return route.abort();
});
const LIVE_PAGE = { active: false };

let worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15000 }));
const extensionId = new URL(worker.url()).host;
const manifest = JSON.parse(fs.readFileSync(path.join(BUILD_DIR, 'manifest.json'), 'utf8'));

check(
  'the built manifest asks for "storage" and no host permission',
  JSON.stringify(manifest.permissions) === '["storage"]' && !manifest.host_permissions,
  `permissions ${JSON.stringify(manifest.permissions)}, host_permissions ${JSON.stringify(manifest.host_permissions ?? null)}`,
);

await mockApi(worker);
await clearStorage(worker);

const page = await context.newPage();
const consoleErrors = [];
page.on('console', (message) => {
  if (message.type() === 'error' && !/net::ERR_FAILED|Failed to load resource/.test(message.text())) {
    consoleErrors.push(message.text());
  }
});
page.on('pageerror', (error) => consoleErrors.push(String(error)));

async function open(fixture, settle = 700) {
  const url = new URL(fixture.url);
  served.set(url.origin + url.pathname, pageHtml(fixture.html, fixture.css));
  await page.goto(fixture.url, { waitUntil: 'load' });
  await sleep(settle);
}

// 1. Every fixture page gets exactly the marks it lists.
const fixtures = [...loadFixtures('x'), ...loadFixtures('bluesky')];
for (const fixture of fixtures) {
  await open(fixture);
  const marks = await marksOn(page);
  const got = marks.map((m) => m.slug).sort();
  const want = [...fixture.expect].sort();
  check(
    `fixture ${fixture.name}: ${want.length} mark${want.length === 1 ? '' : 's'}`,
    JSON.stringify(got) === JSON.stringify(want),
    `at ${new URL(fixture.url).pathname}: ${marks.map((m) => `${m.slug} (${m.where})`).join(', ') || 'no marks'}`,
  );
}

const byName = (name) => fixtures.find((fixture) => fixture.name === name);
const profile = byName('x/logged-out-profile.html');

// 2. The mark sits after the name and its badges, on the name's own line.
await open(profile);
const placement = await page.evaluate(() => {
  const mark = document.querySelector('span[data-opencred-mark="1"]');
  const name = document.querySelector('main h1');
  const a = mark.getBoundingClientRect();
  const b = name.getBoundingClientRect();
  return {
    parent: mark.parentElement.className,
    after: mark.previousElementSibling?.className ?? null,
    sameLine: a.top < b.bottom && a.bottom > b.top,
    right: a.left >= b.right,
  };
});
check(
  'on the logged-out X heading the mark follows the name and its badges on the same line',
  placement.parent === 'name-group' && placement.after === 'badges' && placement.sameLine && placement.right,
  JSON.stringify(placement),
);

const parents = await page.evaluate(() =>
  [...document.querySelectorAll('article span[data-opencred-mark="1"]')].map((mark) => mark.parentElement.className),
);
check(
  'in logged-out X posts the mark sits in the name group, also when the avatar link carries text',
  parents.length === 3 && parents.every((name) => name === 'name-group'),
  parents.join(', '),
);

// 3. Hovering a mark shows whose record it is.
await page.hover('span[data-opencred-mark="1"]');
await sleep(450);
let insp = await inContentScript(page, 'inspector()');
check(
  'the hover inspector names the person',
  insp?.open === 'true' && insp.text.includes('Sam Altman') && /\b83\b/.test(insp.text),
  JSON.stringify(insp?.text ?? null),
);
await page.mouse.move(900, 700);
await sleep(450);

// 4. The inspector's controls can be reached and left with the keyboard alone.
const reached = await tabToMark(page);
await sleep(200);
insp = await inContentScript(page, 'inspector()');
check('Tab reaches a mark and its inspector opens', reached && insp?.open === 'true');
await page.keyboard.press('ArrowDown');
const first = await inContentScript(page, 'inspector()?.focus');
await page.keyboard.press('ArrowDown');
const second = await inContentScript(page, 'inspector()?.focus');
check(
  'Down Arrow moves focus from the mark into the inspector and keeps it there',
  first === 'oc-insp-head' && typeof second === 'string' && second.startsWith('oc-insp-'),
  `first control ${first}, then ${second}`,
);
let steps = 0;
while (steps < 10 && !(await activeIs(page, 'span[data-opencred-mark="1"]'))) {
  await page.keyboard.press('Tab');
  steps += 1;
}
check('Tab past the last control returns focus to the mark', steps > 0 && steps < 10, `${steps} presses`);
await page.keyboard.press('ArrowDown');
await page.keyboard.press('Escape');
await sleep(250);
insp = await inContentScript(page, 'inspector()');
check(
  'Escape closes the inspector and leaves focus on the mark',
  insp === null && (await activeIs(page, 'span[data-opencred-mark="1"]')),
);
await page.keyboard.press('Tab');
check(
  'Tab from the mark moves on through the page, not into the extension',
  !(await activeIs(page, 'span[data-opencred-mark="1"], [data-opencred-overlay], [data-opencred-deep-view]')),
);

// 5. Deep View: an insufficient record, in words, and focus that stays inside the dialog.
await page.keyboard.press('Shift+Tab');
if (!(await activeIs(page, 'span[data-opencred-mark="1"]'))) {
  await page.evaluate(() => document.activeElement?.blur());
  await tabToMark(page);
}
await page.keyboard.press('Enter');
await sleep(900);
let view = await inContentScript(page, 'deepView()');
check('Enter on a mark opens Deep View for that person', view?.label === 'Sam Altman opencred record');
check(
  'an insufficient record shows "Insufficient record" and no score',
  Boolean(view) && view.text.includes('Insufficient record') && !/\b83\b/.test(view.text) && view.text.includes('A score needs five'),
  JSON.stringify(view?.text.slice(0, 160) ?? null),
);
check(
  'a claim without an id or a type is still listed',
  view?.claims.length === 5,
  `claims ${JSON.stringify(view?.claims ?? null)}`,
);

const visited = new Set();
let escaped = false;
for (let i = 0; i < 30; i += 1) {
  await page.keyboard.press(i % 7 === 6 ? 'Shift+Tab' : 'Tab');
  if (!(await activeIs(page, '[data-opencred-deep-view]'))) escaped = true;
  visited.add(await inContentScript(page, 'deepView()?.focus'));
}
check('30 presses of Tab and Shift+Tab never leave the dialog', !escaped, `stops: ${[...visited].join(', ')}`);

await page.evaluate(() => document.querySelector('main a')?.focus());
await sleep(100);
check('focus taken by the page behind the dialog is brought back', await activeIs(page, '[data-opencred-deep-view]'));

const readClaim = async (id) => {
  await inContentScript(
    page,
    `(() => { const el = deep().querySelector('[data-oc-claim-id="${id}"]'); el.focus(); el.click(); return true; })()`,
  );
  await sleep(120);
  return inContentScript(page, 'deepView()');
};
view = await readClaim('one-verdict');
check(
  'a claim with one verdict says "1 verdict", not that judges agreed',
  view.text.includes('1 verdict') && !/\bagreed\b/i.test(view.text),
);
check('focus stays on the claim after the dialog redraws', view.focus === 'claim:one-verdict', `focus ${view.focus}`);
view = await readClaim('three-verdicts');
check(
  'a claim with three verdicts that did not disagree says "3 verdicts agreed"',
  view.text.includes('3 verdicts agreed'),
);
check(
  'evidence is counted as "2 sources", with no claim that they were verified',
  /\b2 sources\b/.test(view.text) && !/verified source/i.test(view.text),
);
view = await readClaim('unknown-outcome');
check(
  'an outcome this version does not know reads "Unknown outcome", not "Mixed"',
  view.text.includes('Unknown outcome') && !view.text.includes('Mixed'),
);
view = await readClaim('no-type');
check(
  'a claim with no verdict count says nothing about judges',
  !/verdict|agreed|Judges/.test(view.claimBody ?? view.text.split('Fixture quote no-type').pop() ?? ''),
);
view = await readClaim('disagreed');
check('a claim the record marks as disagreed says "Judges disagreed"', view.text.includes('Judges disagreed'));
await inContentScript(page, `(() => { deep().querySelector('[data-oc-focus="checks-toggle"]')?.click(); return true; })()`);
await sleep(120);
view = await inContentScript(page, 'deepView()');
check(
  'expanding the agent checks row reveals the disagreement note',
  Boolean(view?.claimBody?.includes('One judge resolved false.')),
);
await inContentScript(page, `(() => { deep().querySelector('[data-oc-claim-id="disagreed"]')?.focus(); return true; })()`);

await page.keyboard.press('ArrowUp');
await sleep(120);
view = await inContentScript(page, 'deepView()');
check(
  'Up Arrow selects the previous claim and moves focus to it',
  view.selected === 'no-type' && view.focus === 'claim:no-type',
  `selected ${view.selected}, focus ${view.focus}`,
);
await page.keyboard.press('Escape');
await sleep(300);
check(
  'Escape closes Deep View and returns focus to the mark',
  (await inContentScript(page, 'deepView()')) === null && (await activeIs(page, 'span[data-opencred-mark="1"]')),
);
await page.keyboard.press('Escape');

// 5b. Opening Deep View on a scrolled React Native Web page (X / Bluesky html,body height:100%)
// never jumps the page back to the top, blocks wheel/key scroll while open, and keeps sidebar list scroll.
for (const layout of [
  {
    name: 'X layout (html+body height:100%, html overflow-y:scroll)',
    url: 'https://x.com/home',
    css: `${FIXTURE_CSS} html, body { height: 100%; margin: 0; } html { overflow-y: scroll; } .spacer { height: 2200px; }`,
    html: `<main><div class="spacer"></div><article id="lower-post" data-testid="tweet"><div data-testid="User-Name"><div class="row"><a href="/elonmusk"><div dir="ltr"><span><span>Elon Musk</span></span></div></a></div><div class="row"><a href="/elonmusk" tabindex="-1"><div dir="ltr"><span>@elonmusk</span></div></a><span>·</span><a href="/elonmusk/status/2120000000000000099"><time datetime="2026-11-20T10:00:00.000Z">Nov 20</time></a></div></div><div data-testid="tweetText"><span>A post lower in the list.</span></div></article><div class="spacer"></div></main>`,
  },
  {
    name: 'Bluesky layout (html+body height:100%, body overflow-y:scroll)',
    url: 'https://bsky.app/profile/garymarcus.bsky.social',
    css: `${FIXTURE_CSS} html, body { height: 100%; margin: 0; } html { overflow: visible; } body { overflow-x: auto; overflow-y: scroll; } .spacer { height: 2200px; }`,
    html: `<main><div class="spacer"></div><div role="link" data-testid="feedItem-by-garymarcus.bsky.social"><div class="row"><a href="/profile/garymarcus.bsky.social" dir="auto" aria-label="View profile">Gary Marcus</a><a href="/profile/garymarcus.bsky.social" dir="auto" aria-label="View profile">&nbsp;@garymarcus.bsky.social</a></div><div dir="auto" data-testid="postText">A post lower in the feed.</div></div><div class="spacer"></div></main>`,
  },
]) {
  await open(layout);
  await page.evaluate(() => window.scrollTo(0, 2000));
  await sleep(100);
  const yBefore = await page.evaluate(() => window.scrollY);
  await page.click('span[data-opencred-mark="1"]');
  await sleep(500);
  const yOnOpen = await page.evaluate(() => window.scrollY);
  // Wheel over the backdrop (outside the dialog) must not scroll the page behind.
  await page.mouse.move(10, 10);
  await page.mouse.wheel(0, 600);
  await sleep(120);
  const yAfterWheel = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('PageDown');
  await sleep(80);
  const yAfterKey = await page.evaluate(() => window.scrollY);

  let sidebarScrollKept = true;
  if (layout.url.includes('x.com')) {
    const sb = await inContentScript(
      page,
      `(() => {
        const list = deep()?.querySelector('.oc-claim-list');
        if (!list || list.scrollHeight <= list.clientHeight) return { ok: false, reason: 'list not scrollable' };
        list.scrollTop = 200;
        const before = list.scrollTop;
        const target = list.querySelector('[data-oc-claim-id="elon-claim-18"]');
        target?.click();
        const after = deep()?.querySelector('.oc-claim-list')?.scrollTop ?? -1;
        return { ok: before > 100 && Math.abs(after - before) <= 2, before, after };
      })()`,
    );
    sidebarScrollKept = Boolean(sb?.ok);
    check(
      'clicking a claim lower in the Deep View sidebar keeps the sidebar scroll position',
      sidebarScrollKept,
      JSON.stringify(sb),
    );
  }

  await page.keyboard.press('Escape');
  await sleep(300);
  const yAfterClose = await page.evaluate(() => window.scrollY);
  // Wheel after closing must scroll the page again.
  await page.mouse.move(640, 400);
  await page.mouse.wheel(0, 300);
  await sleep(150);
  const yAfterUnlockWheel = await page.evaluate(() => window.scrollY);

  check(
    `scroll position is preserved across Deep View open/wheel/key/close on ${layout.name}`,
    yBefore === 2000 &&
      yOnOpen === 2000 &&
      yAfterWheel === 2000 &&
      yAfterKey === 2000 &&
      yAfterClose === 2000 &&
      yAfterUnlockWheel > 2000,
    `before=${yBefore}, open=${yOnOpen}, wheel=${yAfterWheel}, key=${yAfterKey}, close=${yAfterClose}, afterUnlockWheel=${yAfterUnlockWheel}`,
  );
}

// 6. A removed post takes its mark with it: nothing in the extension keeps the mark alive.
await open(profile);
const released = await (async () => {
  await inContentScript(
    page,
    `(globalThis.__markRef = new WeakRef(document.querySelector('#post-embeds-non-subject span[data-opencred-mark]')), true)`,
  );
  await page.evaluate(() => document.getElementById('post-embeds-non-subject').remove());
  await sleep(400);
  const cdp = await context.newCDPSession(page);
  for (let i = 0; i < 3; i += 1) {
    await cdp.send('HeapProfiler.collectGarbage');
    await sleep(150);
  }
  await cdp.detach();
  return inContentScript(page, 'globalThis.__markRef.deref() === undefined');
})();
check('the mark of a removed post is garbage-collected', released);

// 7. A link the page reuses for another account loses its mark.
await open(profile);
await page.evaluate(() => {
  const post = document.getElementById('post-embeds-subject');
  for (const link of post.querySelectorAll(':scope > div:first-child a')) {
    link.setAttribute('href', link.getAttribute('href').replace('/sama', '/someoneelse'));
  }
  post.querySelector('span[dir="ltr"]').firstChild.data = '@someoneelse';
});
await sleep(500);
let marks = await marksOn(page);
check(
  'changing a post\'s author link in place removes its mark',
  !marks.some((m) => m.where === 'post-embeds-subject'),
  marks.map((m) => `${m.slug} (${m.where})`).join(', '),
);

// 8. A page restored from the back/forward cache works again.
const restorePage = async () => {
  await open(profile);
  await page.evaluate(() => {
    window.addEventListener('pageshow', (event) => {
      document.documentElement.setAttribute('data-restored', String(event.persisted));
    });
  });
  await open(byName('x/logged-in-timeline.html'));
  await page.goBack({ waitUntil: 'commit' });
  await sleep(700);
  return page.evaluate(() => document.documentElement.getAttribute('data-restored'));
};
const restored = await restorePage();
if (restored !== 'true') {
  note('this browser did not restore the page from the back/forward cache; sending the same two events instead');
  await open(profile);
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await sleep(700);
}
const before = (await marksOn(page)).length;
await page.evaluate(() => {
  const copy = document.getElementById('embedded-subject').cloneNode(true);
  copy.id = 'added-after-restore';
  copy.querySelector('span[data-opencred-mark]')?.remove();
  document.querySelector('main').appendChild(copy);
});
await sleep(500);
marks = await marksOn(page);
await page.hover('#added-after-restore span[data-opencred-mark="1"]').catch(() => {});
await sleep(450);
insp = await inContentScript(page, 'inspector()');
check(
  `after ${restored === 'true' ? 'a real back/forward-cache restore' : 'pagehide and pageshow(persisted)'} new posts are marked and the inspector opens`,
  before === 4 && marks.some((m) => m.where === 'added-after-restore') && insp?.text.includes('Elon Musk'),
  `${before} marks kept, ${marks.length} after adding a post; inspector ${JSON.stringify(insp?.text ?? null)}`,
);
await page.mouse.move(900, 700);

// 9. The list from the API: an invalid entry is skipped, new people and LinkedIn slugs are used.
const slim = BUNDLED.map(({ claims, linkedin_slug, ...rest }) => ({ ...rest, linkedin_slug: linkedin_slug ?? null }));
const apiList = [
  ...slim.map((s) => (s.slug === 'sam-altman' ? { ...s, linkedin_slug: 'changed-by-the-api' } : s)),
  { slug: 'broken-entry', name: 'Broken', role: '', score: 'not a number', n_resolved: 3 },
  {
    slug: 'new-person',
    name: 'New Person',
    role: 'Added by the API',
    x_handle: 'someoneelse',
    linkedin_slug: 'new-person-123',
    bluesky_handle: null,
    score: 71,
    confidence: 'high',
    n_resolved: 12,
    sub_scores: {},
  },
  { ...slim.find((s) => s.slug === 'elon-musk'), slug: 'no-confidence', name: 'No Confidence', x_handle: 'OpenAI', confidence: undefined },
];
await mockApi(worker, { list: apiList });
await clearStorage(worker);
await open(profile, 1800);
marks = await marksOn(page);
const stored = await readStorage(worker);
const storedSubjects = stored.opencred_subjects ?? [];
check(
  'one invalid entry in the API list is skipped and the other subjects are kept',
  storedSubjects.length === apiList.length - 1 && !storedSubjects.some((s) => s.slug === 'broken-entry'),
  `${storedSubjects.length} of ${apiList.length} entries stored`,
);
check(
  'a person the API adds is matched on the page',
  marks.some((m) => m.slug === 'new-person' && m.where === 'post-mentions-subject'),
  marks.map((m) => `${m.slug} (${m.where})`).join(', '),
);
check(
  'a record with no stated confidence gets no mark',
  !marks.some((m) => m.slug === 'no-confidence'),
);
check(
  'linkedin_slug comes from the API when it carries one',
  storedSubjects.find((s) => s.slug === 'sam-altman')?.linkedin_slug === 'changed-by-the-api' &&
    storedSubjects.find((s) => s.slug === 'new-person')?.linkedin_slug === 'new-person-123',
);
const KNOWN_KEYS = [
  'opencred_settings',
  'enabledX',
  'enabledLinkedIn',
  'enabledBluesky',
  'opencred_subjects',
  'opencred_subjects_updated_at',
  'opencred_subjects_last_failed_at',
];
const strayKeys = Object.keys(stored).filter((key) => !KNOWN_KEYS.includes(key));
check('chrome.storage.local holds only the disclosed keys', strayKeys.length === 0, Object.keys(stored).join(', '));

// 10. The popup words a record without a score the same way.
const popup = await context.newPage();
await popup.goto(`chrome-extension://${extensionId}/popup.html`);
await popup.fill('input', 'no confidence');
await sleep(200);
const popupUnstated = await popup.innerText('body');
await popup.fill('input', 'sam altman');
await sleep(200);
const popupScored = await popup.innerText('body');
check(
  'the popup shows a score for a scored record and words for one without',
  /Sam Altman[\s\S]*\b83\b/.test(popupScored) && popupUnstated.includes('Confidence not stated') && !/\b58\b/.test(popupUnstated),
  JSON.stringify(popupUnstated.replace(/\s+/g, ' ').slice(0, 120)),
);
await popup.close();

// 11. What left the pages and the service worker.
const workerRequests = [
  ...new Set([...workerNetwork, ...(await worker.evaluate(() => globalThis.__requests ?? []))]),
];
const unexpectedWorker = workerRequests.filter((url) => !/^https:\/\/opencred\.ai\/api\/subjects(\/[a-z0-9-]+)?$/.test(url));
const pageUrls = [...new Set(pageRequests.map((request) => request.url))];
const unexpectedPage = pageUrls.filter((url) => !/^https:\/\/opencred\.ai\/avatars\/[a-z0-9-]+\.[a-z]+$/.test(url));
check(
  'the service worker asked only for the subject list and single records',
  unexpectedWorker.length === 0,
  workerRequests.join(', '),
);
check(
  'the only requests a page made for the extension were avatars on opencred.ai, sent without a referrer',
  pageUrls.length > 0 && unexpectedPage.length === 0 && pageRequests.every((request) => request.referer === null),
  pageUrls.join(', ') || 'no requests',
);
check('no errors were logged by the pages', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));

// ----------------------------------------------------------------------- live

if (LIVE) {
  await unmockApi(worker);
  await clearStorage(worker);
  served.clear();
  LIVE_PAGE.active = true;

  const live = await context.newPage();
  const visit = async (url, settle = 9000) => {
    let status = null;
    try {
      const response = await live.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      status = response?.status() ?? null;
    } catch (error) {
      status = `failed: ${String(error).slice(0, 80)}`;
    }
    await sleep(settle);
    return status;
  };

  // The live API, read by the service worker with no host permission.
  const bskyStatus = await visit('https://bsky.app/profile/garymarcus.bsky.social');
  const liveStore = await readStorage(worker);
  const liveList = liveStore.opencred_subjects ?? [];
  check(
    'live: the service worker fetched the subject list from opencred.ai without a host permission',
    liveList.length >= 30 && liveStore.opencred_subjects_updated_at > 0,
    `${liveList.length} subjects stored`,
  );
  const liveDetail = await worker.evaluate(async () => {
    const response = await fetch('https://opencred.ai/api/subjects/gary-marcus', { credentials: 'omit' });
    const body = await response.json();
    return { status: response.status, claims: body.claims?.length ?? 0 };
  });
  check('live: a single record can be fetched the same way', liveDetail.status === 200 && liveDetail.claims > 0, JSON.stringify(liveDetail));

  const bskyMarks = await marksOn(live);
  const bskyInfo = await live.evaluate(() => ({
    header: Boolean(document.querySelector('[data-testid="profileHeaderDisplayName"] span[data-opencred-mark]')),
    posts: document.querySelectorAll('[data-testid^="feedItem-by-"]').length,
    ownPosts: document.querySelectorAll('[data-testid="feedItem-by-garymarcus.bsky.social"]').length,
    repostLines: [...document.querySelectorAll('a[aria-label^="Reposted by"]')].filter((a) =>
      a.parentElement?.parentElement?.querySelector('span[data-opencred-mark]') && !a.closest('[data-testid^="feedItem"]')?.matches('[data-testid="feedItem-by-garymarcus.bsky.social"]'),
    ).length,
  }));
  check(
    'live bsky.app/profile/garymarcus.bsky.social: the header and the subject\'s own posts are marked',
    bskyStatus === 200 && bskyInfo.header && bskyMarks.length > 1 && bskyMarks.every((m) => m.slug === 'gary-marcus'),
    `HTTP ${bskyStatus}; ${bskyMarks.length} marks; ${bskyInfo.posts} posts loaded, ${bskyInfo.ownPosts} by the subject; marks on "Reposted by" lines of other people's posts: ${bskyInfo.repostLines}`,
  );

  // Live scroll preservation check on bsky.app.
  await live.evaluate(() => window.scrollTo(0, 1800));
  await sleep(800);
  const liveScrollBefore = await live.evaluate(() => {
    const marks = [...document.querySelectorAll('span[data-opencred-mark="1"]')];
    const visible = marks.find((m) => {
      const r = m.getBoundingClientRect();
      return r.top > 50 && r.bottom < window.innerHeight - 50 && r.width > 0;
    });
    if (visible) visible.setAttribute('data-oc-live-scroll-target', '1');
    return { scrollY: window.scrollY, found: Boolean(visible) };
  });
  if (liveScrollBefore.found && liveScrollBefore.scrollY >= 1000) {
    await live.click('span[data-oc-live-scroll-target="1"]');
    await sleep(600);
    const liveScrollOpen = await live.evaluate(() => window.scrollY);
    await live.keyboard.press('Escape');
    await sleep(350);
    const liveScrollClose = await live.evaluate(() => window.scrollY);
    check(
      'live bsky.app: opening and closing Deep View preserves feed scroll position',
      Math.abs(liveScrollOpen - liveScrollBefore.scrollY) <= 2 &&
        Math.abs(liveScrollClose - liveScrollBefore.scrollY) <= 2,
      `before=${liveScrollBefore.scrollY}, open=${liveScrollOpen}, close=${liveScrollClose}`,
    );
  }

  const otherStatus = await visit('https://bsky.app/profile/bsky.app');
  const otherMarks = await marksOn(live);
  check(
    'live bsky.app/profile/bsky.app (not a subject): the header is not marked',
    otherStatus === 200 && !otherMarks.some((m) => m.where === 'profileHeaderDisplayName'),
    `HTTP ${otherStatus}; ${otherMarks.length} marks ${JSON.stringify(otherMarks.slice(0, 4))}`,
  );

  const xStatus = await visit('https://x.com/sama', 10000);
  const xMarks = await marksOn(live);
  const xInfo = await live.evaluate(() => ({
    testids: document.querySelectorAll('[data-testid]').length,
    articles: document.querySelectorAll('article').length,
    h1: document.querySelector('main h1')?.textContent ?? null,
  }));
  if (xStatus === 200 && xInfo.articles > 0) {
    check(
      'live x.com/sama, logged out: the heading and the account\'s posts are marked',
      xMarks.some((m) => m.slug === 'sam-altman'),
      `${xMarks.length} marks; ${xInfo.articles} posts; ${xInfo.testids} data-testid attributes; ${JSON.stringify(xMarks)}`,
    );
  } else {
    note(`live x.com/sama could not be checked: HTTP ${xStatus}, ${xInfo.articles} posts in the page. x.com refuses this headless browser.`);
  }
  await live.close();
}

await context.close();
fs.rmSync(profileDir, { recursive: true, force: true });

// ---------------------------------------------------------------- screenshots

// A fresh browser, so nothing from the checks above (test records, cached details) is on screen.
// The page is store-assets/demo/profile.html served at https://x.com/sama; the records are the
// ones bundled with the extension, shown exactly as the extension shows them.
if (SCREENSHOTS) {
  const shotDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opencred-shots-'));
  const shotContext = await chromium.launchPersistentContext(shotDir, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${BUILD_DIR}`, `--load-extension=${BUILD_DIR}`],
  });
  const shotRecords = { ...bundledBySlug };
  if (RECORDS_DIR) {
    for (const file of fs.readdirSync(RECORDS_DIR).filter((name) => name.endsWith('.json'))) {
      const record = JSON.parse(fs.readFileSync(path.join(RECORDS_DIR, file), 'utf8'));
      if (typeof record?.slug === 'string') shotRecords[record.slug] = record;
    }
  }
  const demoHtml = pageHtml(
    fs.readFileSync(path.join(STORE_DIR, 'demo', 'profile.html'), 'utf8'),
    fs.readFileSync(path.join(STORE_DIR, 'demo', 'demo.css'), 'utf8'),
  );
  await shotContext.route('**/*', (route) => {
    const request = route.request();
    if (request.url().startsWith('chrome-extension:')) return route.continue();
    if (request.isNavigationRequest() && request.url() === 'https://x.com/sama') {
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: demoHtml });
    }
    return route.abort();
  });
  const shotWorker =
    shotContext.serviceWorkers()[0] ?? (await shotContext.waitForEvent('serviceworker', { timeout: 15000 }));
  await shotWorker.evaluate((records) => {
    globalThis.fetch = async (input) => {
      const url = String(input?.url ?? input);
      const slug = url.match(/\/api\/subjects\/([a-z0-9-]+)$/)?.[1];
      const body = slug && records[slug] ? records[slug] : { error: 'unavailable' };
      return new Response(JSON.stringify(body), {
        status: slug && records[slug] ? 200 : 503,
        headers: { 'content-type': 'application/json' },
      });
    };
  }, shotRecords);

  const shots = await shotContext.newPage();
  await shots.goto('https://x.com/sama', { waitUntil: 'load' });
  await sleep(900);
  fs.mkdirSync(STORE_DIR, { recursive: true });
  const marksShot = await shots.screenshot({ path: path.join(STORE_DIR, '1-marks-beside-names-1280x800.png') });
  await shots.hover('#quoted span[data-opencred-mark="1"]');
  await sleep(700);
  await shots.screenshot({ path: path.join(STORE_DIR, '2-hover-inspector-1280x800.png') });
  await shots.mouse.move(1100, 700);
  await sleep(400);
  await shots.click('main h1 ~ span[data-opencred-mark="1"], .name-group > span[data-opencred-mark="1"]');
  await sleep(1300);
  await shots.screenshot({ path: path.join(STORE_DIR, '3-deep-view-1280x800.png') });

  // 4. The toolbar popup, photographed on its own page and placed over the first screenshot where
  // the browser shows it. Headless Chromium cannot open a toolbar popup in place.
  const dataUri = (png) => `data:image/png;base64,${png.toString('base64')}`;
  const popupShot = await shotContext.newPage();
  await popupShot.setViewportSize({ width: 308, height: 200 });
  await popupShot.goto(`chrome-extension://${new URL(shotWorker.url()).host}/popup.html`);
  await popupShot.fill('input', 'sam');
  await sleep(500);
  const popupPng = await popupShot.locator('body').screenshot();
  const composed = await shotContext.newPage();
  await composed.setContent(
    `<body style="margin:0;width:1280px;height:800px;overflow:hidden;position:relative">
       <img src="${dataUri(marksShot)}" style="display:block;width:1280px;height:800px">
       <img src="${dataUri(popupPng)}" style="position:absolute;top:10px;right:22px;width:308px;border-radius:10px;border:1px solid rgba(0,0,0,.14);box-shadow:0 12px 36px rgba(0,0,0,.22)">
     </body>`,
  );
  await composed.screenshot({ path: path.join(STORE_DIR, '4-popup-1280x800.png') });

  // Promotional tiles: the icon, the name and the listing's one-line summary.
  const tileHtml = fs.readFileSync(path.join(STORE_DIR, 'demo', 'tile.html'), 'utf8');
  const icon = dataUri(fs.readFileSync(path.join(EXTENSION_DIR, 'public', 'icon', '128.png')));
  for (const [size, width, height] of [['small', 440, 280], ['marquee', 1400, 560]]) {
    await composed.setViewportSize({ width, height });
    await composed.setContent(tileHtml.replace('{{ICON}}', icon).replace('{{SIZE}}', size));
    await sleep(200);
    await composed.screenshot({ path: path.join(STORE_DIR, `promo-${size}-${width}x${height}.png`) });
  }
  await shotContext.close();
  fs.rmSync(shotDir, { recursive: true, force: true });
  note(`screenshots written to ${STORE_DIR}`);
}

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length} of ${results.length} checks passed.`);
process.exit(failed.length === 0 ? 0 : 1);
