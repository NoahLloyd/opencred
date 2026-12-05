#!/usr/bin/env node
/**
 * Renders a studio-quality 1920x1080 60fps Chrome Web Store demo video (MP4, H.264)
 * using deterministic frame-by-frame Playwright rendering + ffmpeg encoding.
 *
 * Captures REAL Deep View modals (two real claims for Elon Musk: Mostly false & Resolved true)
 * and the REAL Toolbar Popup (Active on linkedin.com) straight from the built extension at 2x Retina.
 *
 * Usage:
 *   TMPDIR=/tmp NODE_PATH=/path/to/playwright/node_modules node extension/scripts/render-store-video.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXTENSION_DIR = path.join(HERE, '..');
const REPO_ROOT = path.join(EXTENSION_DIR, '..');
const WEB_DIR = path.join(REPO_ROOT, 'web');
const BUILD_DIR = path.join(EXTENSION_DIR, '.output', 'chrome-mv3');
const STORE_DIR = path.join(EXTENSION_DIR, 'store-assets');

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const FPS = 60;
const DURATION_S = 25.5;
const TOTAL_FRAMES = Math.round(FPS * DURATION_S);
const WIDTH = 1920;
const HEIGHT = 1080;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function dataUri(filePath, mime) {
  return `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`;
}

function findNextFont(prefix) {
  const mediaDir = path.join(WEB_DIR, '.next', 'static', 'media');
  if (!fs.existsSync(mediaDir)) return null;
  const hit = fs.readdirSync(mediaDir).find((f) => f.startsWith(prefix) && f.endsWith('.woff2'));
  return hit ? path.join(mediaDir, hit) : null;
}

const INTER_WOFF2 = findNextFont('07c7676b89ed2778');
const GEIST_MONO_WOFF2 = findNextFont('07a39a8a4660cc7c');

const FONT_CSS = `
${
  INTER_WOFF2
    ? `@font-face { font-family: "Inter"; font-style: normal; font-weight: 100 900; font-display: block; src: url("${dataUri(INTER_WOFF2, 'font/woff2')}") format("woff2"); }`
    : ''
}
${
  GEIST_MONO_WOFF2
    ? `@font-face { font-family: "Geist Mono"; font-style: normal; font-weight: 100 900; font-display: block; src: url("${dataUri(GEIST_MONO_WOFF2, 'font/woff2')}") format("woff2"); }`
    : ''
}
`;

const rawSubjects = JSON.parse(fs.readFileSync(path.join(WEB_DIR, 'src/data/subjects.json'), 'utf8'));
const SUBJECTS = Array.isArray(rawSubjects) ? rawSubjects : rawSubjects.subjects;
const SUBJECT_BY_SLUG = Object.fromEntries(SUBJECTS.map((s) => [s.slug, s]));

const AVATAR_URI = (slug) => {
  const p = path.join(WEB_DIR, 'public/avatars', `${slug}.jpg`);
  return fs.existsSync(p) ? dataUri(p, 'image/jpeg') : '';
};

const ICON_128_URI = dataUri(path.join(EXTENSION_DIR, 'public/icon/128.png'), 'image/png');
const SKY_WEBP_URI = dataUri(path.join(WEB_DIR, 'public/footer-dithered-sky.webp'), 'image/webp');

// ------------------------------------------------------------------ SVG helpers

function scoreColor(score, dark = false) {
  if (score >= 75) return dark ? '#22C55E' : '#18794E';
  if (score >= 65) return dark ? '#A1A1AA' : '#737373';
  return dark ? '#F59E0B' : '#C87D28';
}

function subScoreColor(score) {
  if (score >= 75) return '#18794E';
  if (score >= 60) return '#1C1C1C';
  return '#C87D28';
}

function scorePiePath(score) {
  const share = Math.max(0.06, Math.min(0.999, score / 100));
  const angle = share * 2 * Math.PI;
  const x = Math.round((7 + 3.5 * Math.sin(angle)) * 100) / 100;
  const y = Math.round((7 - 3.5 * Math.cos(angle)) * 100) / 100;
  return `M7 7V3.5A3.5 3.5 0 ${share > 0.5 ? 1 : 0} 1 ${x} ${y}Z`;
}

function scoreRingSvg(score, size = 16, { dark = false } = {}) {
  const color = scoreColor(score, dark);
  return `<svg width="${size}" height="${size}" viewBox="0 0 14 14" fill="none" style="flex-shrink:0;display:block">
    <circle cx="7" cy="7" r="5.5" fill="none" stroke="${color}" stroke-width="1.5"/>
    <path d="${scorePiePath(score)}" fill="${color}"/>
  </svg>`;
}

function logoMarkSvg(size = 24, color = '#1C1C1C') {
  return `<svg width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" style="flex-shrink:0;display:block">
    <circle cx="10" cy="10" r="8.25" fill="none" stroke="${color}" stroke-width="1.65"/>
    <path d="M10 10V4.5A5.5 5.5 0 1 1 6.2 14Z" fill="${color}"/>
  </svg>`;
}

const X_VERIFIED = (size = 17) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 22 22" fill="none" style="flex-shrink:0"><path d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z" fill="#1D9BF0"/></svg>`;

const CHEV_RIGHT = `<svg width="13" height="13" viewBox="0 0 12 12" fill="none" style="flex-shrink:0"><path d="M4.5 2.5L8 6L4.5 9.5" stroke="#8A8A8A" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function hoverInspectorHtml(slug, idAttr, { width = 264 } = {}) {
  const s = SUBJECT_BY_SLUG[slug];
  const score = Math.round(s.score);
  const rows = [
    ['Factual', s.sub_scores?.factual?.score],
    ['Promises', s.sub_scores?.promise?.score],
    ['Predictions', s.sub_scores?.prediction?.score],
  ].filter(([, v]) => typeof v === 'number');

  return `
    <div id="${idAttr}" style="width:${width}px;border-radius:14px;overflow:hidden;background:#FFFFFF;border:1px solid #E2E2E6;box-shadow:0 2px 4px rgba(0,0,0,0.04), 0 18px 44px rgba(0,0,0,0.13), 0 4px 12px rgba(0,0,0,0.06);color:#1C1C1C;">
      <div id="${idAttr}-head" style="padding:12px 15px;border-bottom:1px solid #EFEFEF;display:flex;flex-direction:column;gap:7px;transition:background-color 80ms linear;">
        <div style="font-size:14.5px;font-weight:600;line-height:1.2;letter-spacing:-0.01em;color:#1C1C1C;">${esc(s.name)}</div>
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <span style="display:inline-flex;align-items:center;gap:7px;">
            ${scoreRingSvg(score, 17)}
            <span style="font-size:16px;font-weight:600;line-height:20px;font-variant-numeric:tabular-nums;">${score}</span>
          </span>
          <span style="display:inline-flex;align-items:center;gap:3px;font-size:13.5px;line-height:18px;color:#6B6B6B;font-variant-numeric:tabular-nums;">
            <span>${s.n_resolved} claims</span>
            ${CHEV_RIGHT}
          </span>
        </div>
      </div>
      <div style="padding:10px 15px 12px;display:flex;flex-direction:column;gap:7px;">
        ${rows
          .map(
            ([label, val]) => `
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:14px;line-height:20px;">
            <span style="color:#6B6B6B;">${label}</span>
            <span style="font-weight:500;font-variant-numeric:tabular-nums;color:${subScoreColor(Math.round(val))};">${Math.round(val)}</span>
          </div>`,
          )
          .join('')}
      </div>
    </div>
  `;
}

// ------------------------------------------------------------------ capture real extension screens

async function captureExtensionScreens() {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opencred-vid-ext-'));
  const context = await chromium.launchPersistentContext(profileDir, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
    args: [`--disable-extensions-except=${BUILD_DIR}`, `--load-extension=${BUILD_DIR}`],
  });

  try {
    const demoHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>${FONT_CSS} body { font-family: "Inter", sans-serif; margin: 0; background: #fff; padding: 32px; }</style>
</head>
<body>
  <main>
    <div class="profile">
      <span class="name-group"><h1 dir="auto"><span>Elon Musk</span></h1><div class="badges"></div></span>
      <span class="handle"><span dir="ltr">@elonmusk</span></span>
    </div>
  </main>
</body>
</html>`;

    await context.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith('chrome-extension:')) return route.continue();
      if (route.request().isNavigationRequest() && url === 'https://x.com/elonmusk') {
        return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: demoHtml });
      }
      const avatarMatch = url.match(/^https:\/\/opencred\.ai\/avatars\/([a-z0-9-]+)\.jpg$/);
      if (avatarMatch) {
        const avatarPath = path.join(WEB_DIR, 'public/avatars', `${avatarMatch[1]}.jpg`);
        if (fs.existsSync(avatarPath)) {
          return route.fulfill({ status: 200, contentType: 'image/jpeg', body: fs.readFileSync(avatarPath) });
        }
      }
      return route.abort();
    });

    const worker =
      context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15000 }));
    const extensionId = new URL(worker.url()).host;

    await worker.evaluate((records) => {
      globalThis.fetch = async (input) => {
        const url = String(input?.url ?? input);
        const slug = url.match(/\/api\/subjects\/([a-z0-9-]+)$/)?.[1];
        if (slug && records[slug]) {
          return new Response(JSON.stringify(records[slug]), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ error: 'unavailable' }), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        });
      };
    }, SUBJECT_BY_SLUG);

    const page = await context.newPage();
    await page.goto('https://x.com/elonmusk', { waitUntil: 'load' });
    await sleep(900);
    await page.click('span[data-opencred-mark="1"]');
    await sleep(1100);

    const cdp = await context.newCDPSession(page);
    const contexts = [];
    cdp.on('Runtime.executionContextCreated', (e) => contexts.push(e.context));
    await cdp.send('Runtime.enable');
    const { frameTree } = await cdp.send('Page.getFrameTree');
    const extWorld = contexts.find(
      (c) =>
        c.auxData?.type === 'isolated' &&
        c.auxData?.frameId === frameTree.frame.id &&
        String(c.origin).startsWith('chrome-extension://'),
    );

    const evalExt = async (expr) => {
      const res = await cdp.send('Runtime.evaluate', {
        contextId: extWorld.id,
        expression: expr,
        returnByValue: true,
      });
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description ?? 'ext eval error');
      return res.result.value;
    };

    // Inject Inter variable font inside closed shadow root & select claim 1 ("𝕏 is the number 1 source of news on Earth.")
    await evalExt(`(() => {
      const root = chrome.dom.openOrClosedShadowRoot(document.querySelector('[data-opencred-deep-view]'));
      const st = document.createElement('style');
      st.textContent = ${JSON.stringify(FONT_CSS)};
      root.prepend(st);
      root.querySelector('[data-oc-claim-id="c_ba4031f93ee0"]')?.click();
      return true;
    })()`);
    await sleep(450);

    const rect = await evalExt(`(() => {
      const root = chrome.dom.openOrClosedShadowRoot(document.querySelector('[data-opencred-deep-view]'));
      const r = root.querySelector('.oc-window').getBoundingClientRect();
      // Also find the relative coordinates of the second claim button (SpaceX 96 launches) for exact cursor targeting!
      const b2 = root.querySelector('[data-oc-claim-id="c_bffe90f2ab15"]')?.getBoundingClientRect();
      return {
        x: r.x, y: r.y, width: r.width, height: r.height,
        claim2RelX: b2 ? (b2.left + b2.width * 0.55 - r.left) / r.width : 0.14,
        claim2RelY: b2 ? (b2.top + b2.height * 0.5 - r.top) / r.height : 0.37,
      };
    })()`);

    const dvClaim1Png = await page.screenshot({
      clip: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
    });

    // Switch to claim 2 ("Congrats to the SpaceX team on achieving 96 launches in 2023!" -> Resolved true)
    await evalExt(`(() => {
      const root = chrome.dom.openOrClosedShadowRoot(document.querySelector('[data-opencred-deep-view]'));
      root.querySelector('[data-oc-claim-id="c_bffe90f2ab15"]')?.click();
      return true;
    })()`);
    await sleep(350);

    const dvClaim2Png = await page.screenshot({
      clip: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
    });
    await cdp.detach();

    // Capture REAL Toolbar Popup for Active on linkedin.com (matches Act 3 -> Act 4 continuity!)
    const popupPage = await context.newPage();
    await popupPage.setViewportSize({ width: 308, height: 480 });
    await popupPage.addInitScript(() => {
      if (chrome.tabs) {
        chrome.tabs.query = async () => [{ id: 888 }];
        chrome.tabs.sendMessage = async (_id, msg) => {
          if (msg?.type === 'OPENCRED_GET_PAGE_SUBJECTS') {
            return {
              platform: 'linkedin',
              slugs: ['satya-nadella', 'bill-gates', 'ray-dalio'],
            };
          }
          return undefined;
        };
      }
    });
    await popupPage.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: 'load' });
    await popupPage.addStyleTag({ content: FONT_CSS });
    await sleep(450);
    await popupPage.evaluate(() => document.activeElement?.blur());
    await sleep(150);
    const popupPng = await popupPage.locator('.popup-shell').screenshot();

    return {
      dvClaim1Uri: `data:image/png;base64,${dvClaim1Png.toString('base64')}`,
      dvClaim2Uri: `data:image/png;base64,${dvClaim2Png.toString('base64')}`,
      dvWidth: Math.round(rect.width),
      dvHeight: Math.round(rect.height),
      claim2RelX: rect.claim2RelX,
      claim2RelY: rect.claim2RelY,
      popupUri: `data:image/png;base64,${popupPng.toString('base64')}`,
    };
  } finally {
    await context.close();
    fs.rmSync(profileDir, { recursive: true, force: true });
  }
}

// ------------------------------------------------------------------ interactive deterministic video scene

function buildVideoSceneHtml(ext) {
  const xPosts = [
    { slug: 'warren-buffett', handle: 'WarrenBuffett', date: 'May 2, 2013', body: 'Warren is in the house.', replies: '11K', reposts: '130K', likes: '135K', views: '12M' },
    { slug: 'dario-amodei', handle: 'DarioAmodei', date: 'Sep 23, 2026', body: 'As we’ve demonstrated today, humans can collaborate with AI to perform the experiments, validate key results in a few weeks and, if necessary, work with the AI to iterate on what they find.', replies: '412', reposts: '1.1K', likes: '6.8K', views: '1.4M' },
    { slug: 'elon-musk', handle: 'elonmusk', date: 'Dec 31, 2024', body: '𝕏 is the number 1 source of news on Earth.', replies: '21K', reposts: '38K', likes: '312K', views: '48M', target: 'elon' },
    { slug: 'nassim-taleb', handle: 'nntaleb', date: 'Sep 19, 2025', body: 'scientists that come up with new ideas & frameworks are more often the experienced ones, not the young as we tend to believe.', replies: '318', reposts: '1.4K', likes: '11K', views: '1.9M' },
    { slug: 'sam-altman', handle: 'sama', date: 'Dec 4, 2024', body: 'each weekday, we will have a livestream with a launch or demo, some big ones and some stocking stuffers.', replies: '4.2K', reposts: '12K', likes: '76K', views: '14M' },
  ];

  const bskyPosts = [
    { slug: 'yann-lecun', handle: 'yann-lecun.bsky.social', date: 'Dec 2, 2024', body: "The total distance flown passengers on US airlines since the last crash is 2.3 light-years. That's about 2.2*10^13 km. The last crash was on Feb 12, 2009.", replies: '4', reposts: '8', likes: '161' },
    { slug: 'gary-marcus', handle: 'garymarcus.bsky.social', date: 'Aug 18, 2026', body: 'Breaking: Young adults are now more concerned about AI than enthusiastic. via @pewresearch.org', replies: '10', reposts: '24', likes: '73', target: 'gary' },
    { slug: 'bill-gates', handle: 'billgates.bsky.social', date: 'Oct 29, 2025', body: 'Climate change is one of the most serious challenges we face, and I’m committed as ever to supporting breakthroughs that will help the world reach net-zero.', replies: '137', reposts: '38', likes: '278' },
    { slug: 'rodney-brooks', handle: 'rodneyabrooks.bsky.social', date: 'Jul 22, 2026', body: "Report from Tesla's earnings call today. The magical-thinking promises about Optimus have caused so many others to pile on to the humanoid in the sky dream.", replies: '0', reposts: '3', likes: '30' },
  ];

  const liPosts = [
    { slug: 'satya-nadella', headline: 'Chairman and CEO at Microsoft', degree: '3rd+', date: 'Nov 24, 2026', body: "Outcome per dollar is the frontier. We're advancing it at every layer: FLOPs-efficient pretraining (MAI Base 2), long RL climbs (Rocket), and token-efficient models." },
    { slug: 'bill-gates', headline: 'Co-founder, Microsoft · Chair, Gates Foundation', degree: '3rd+', date: 'Jul 1, 2022', body: "Whether you're a recent grad or a college dropout, I'm sure your resume looks a lot better than mine did 48 years ago." },
    { slug: 'ray-dalio', headline: 'Founder, CIO Mentor & Member of the Bridgewater Board', degree: '3rd+', date: 'Dec 2020', body: 'When one is in late Stage 5 (like the US is now) the biggest question is how much the system will bend before it breaks.' },
    { slug: 'yann-lecun', headline: 'Co-founder, AMI Labs · Professor at NYU', degree: '2nd', date: 'Mar 10, 2026', body: "We just completed our seed round: $1.03B / 890M€, one of the largest seeds ever, probably the largest for a European company. We're hiring!" },
  ];

  const renderXFeed = xPosts
    .map((p) => {
      const s = SUBJECT_BY_SLUG[p.slug];
      const sc = Math.round(s.score);
      const isElon = p.target === 'elon';
      return `<div ${isElon ? 'id="elon-row"' : ''} style="padding:20px 28px;border-bottom:1px solid #EFEFEF;">
        <div style="display:flex;align-items:flex-start;gap:14px;">
          <img src="${AVATAR_URI(p.slug)}" style="width:46px;height:46px;border-radius:999px;object-fit:cover;border:1px solid rgba(0,0,0,0.08);flex-shrink:0;" alt=""/>
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;height:26px;">
              <span style="font-size:17px;font-weight:600;color:#1C1C1C;letter-spacing:-0.01em;">${esc(s.name)}</span>
              <span style="margin-left:4px;display:inline-flex;">${X_VERIFIED(18)}</span>
              ${
                isElon
                  ? `<span id="elon-pill" style="margin:0 6px 0 5px;display:inline-flex;align-items:center;height:26px;border-radius:999px;padding:0;background:rgba(255,255,255,0);box-shadow:inset 0 0 0 1px rgba(223,223,227,0), 0 0 0 rgba(0,0,0,0);">
                      ${scoreRingSvg(sc, 17)}
                      <span id="elon-pill-num" style="display:inline-block;overflow:hidden;width:0px;opacity:0;margin-left:0px;font-size:14.5px;font-weight:500;color:#1C1C1C;font-variant-numeric:tabular-nums;">${sc}</span>
                    </span>`
                  : `<span style="margin:0 6px 0 5px;display:inline-flex;">${scoreRingSvg(sc, 17)}</span>`
              }
              <span style="font-size:16px;color:#737373;">@${esc(p.handle)} · ${esc(p.date)}</span>
            </div>
            <p style="margin:5px 0 0;font-size:17px;line-height:25px;color:#1C1C1C;">${esc(p.body)}</p>
            <div style="display:flex;align-items:center;justify-content:space-between;padding-top:10px;padding-right:42px;font-size:14px;color:#8A8A8A;font-variant-numeric:tabular-nums;">
              <span>${p.replies} replies</span><span>${p.reposts} reposts</span><span>${p.likes} likes</span><span>${p.views} views</span>
            </div>
          </div>
        </div>
      </div>`;
    })
    .join('');

  const renderBskyFeed = bskyPosts
    .map((p) => {
      const s = SUBJECT_BY_SLUG[p.slug];
      const sc = Math.round(s.score);
      const isGary = p.target === 'gary';
      return `<div ${isGary ? 'id="gary-row"' : ''} style="padding:20px 28px;border-bottom:1px solid #E8EDF2;">
        <div style="display:flex;align-items:flex-start;gap:14px;">
          <img src="${AVATAR_URI(p.slug)}" style="width:44px;height:44px;border-radius:999px;object-fit:cover;border:1px solid rgba(0,0,0,0.08);flex-shrink:0;" alt=""/>
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;height:25px;">
              <span style="font-size:17px;font-weight:600;color:#1C1C1C;">${esc(s.name)}</span>
              ${
                isGary
                  ? `<span id="gary-pill" style="margin:0 6px;display:inline-flex;align-items:center;height:26px;border-radius:999px;padding:0;background:rgba(255,255,255,0);box-shadow:inset 0 0 0 1px rgba(223,223,227,0), 0 0 0 rgba(0,0,0,0);">
                      ${scoreRingSvg(sc, 17)}
                      <span id="gary-pill-num" style="display:inline-block;overflow:hidden;width:0px;opacity:0;margin-left:0px;font-size:14.5px;font-weight:500;color:#1C1C1C;font-variant-numeric:tabular-nums;">${sc}</span>
                    </span>`
                  : `<span style="margin:0 6px;display:inline-flex;">${scoreRingSvg(sc, 17)}</span>`
              }
              <span style="font-size:15.5px;color:#6B7280;">@${esc(p.handle)} · ${esc(p.date)}</span>
            </div>
            <p style="margin:5px 0 0;font-size:16.5px;line-height:24px;color:#1C1C1C;">${esc(p.body)}</p>
            <div style="display:flex;align-items:center;gap:48px;padding-top:9px;font-size:13.5px;color:#6B7280;font-variant-numeric:tabular-nums;">
              <span>${p.replies} replies</span><span>${p.reposts} reposts</span><span>${p.likes} likes</span>
            </div>
          </div>
        </div>
      </div>`;
    })
    .join('');

  const renderLiFeed = `<div style="padding:14px 20px;display:flex;flex-direction:column;gap:12px;">
    ${liPosts
      .map((p) => {
        const s = SUBJECT_BY_SLUG[p.slug];
        const sc = Math.round(s.score);
        return `<div style="background:#FFFFFF;border:1px solid #E5E3DF;border-radius:12px;padding:16px 20px;">
          <div style="display:flex;align-items:flex-start;gap:12px;">
            <img src="${AVATAR_URI(p.slug)}" style="width:44px;height:44px;border-radius:999px;object-fit:cover;border:1px solid rgba(0,0,0,0.08);flex-shrink:0;" alt=""/>
            <div style="flex:1;min-width:0;">
              <div style="display:flex;align-items:center;gap:6px;">
                <span style="font-size:16px;font-weight:600;color:#1C1C1C;">${esc(s.name)}</span>
                ${scoreRingSvg(sc, 16)}
                <span style="font-size:13.5px;color:#6B6B6B;">• ${p.degree}</span>
              </div>
              <div style="font-size:13.5px;color:#6B6B6B;">${esc(p.headline)}</div>
              <div style="font-size:12.5px;color:#8A8A8A;">${esc(p.date)}</div>
            </div>
          </div>
          <p style="margin:10px 0 0;font-size:15.5px;line-height:22.5px;color:#1C1C1C;">${esc(p.body)}</p>
        </div>`;
      })
      .join('')}
  </div>`;

  // Deep view target rendered size inside the 1920x1080 frame
  const dvScale = Math.min(1380 / ext.dvWidth, 780 / ext.dvHeight);
  const dvW = Math.round(ext.dvWidth * dvScale);
  const dvH = Math.round(ext.dvHeight * dvScale);
  const dvLeft = Math.round((WIDTH - dvW) / 2);
  const dvTop = Math.round((HEIGHT - dvH) / 2 + 28);
  const claim2TargetX = Math.round(dvLeft + dvW * ext.claim2RelX);
  const claim2TargetY = Math.round(dvTop + dvH * ext.claim2RelY);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  ${FONT_CSS}
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden;
    font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    font-feature-settings: "cv02", "cv03", "cv04", "cv11";
    -webkit-font-smoothing: antialiased;
    background: radial-gradient(95% 85% at 50% 0%, #FFFFFF 0%, #F3F4F6 100%);
    color: #1C1C1C;
  }
  .mono { font-family: "Geist Mono", ui-monospace, monospace; }
</style>
</head>
<body>
  <!-- ACT 0: Opening Hero Title -->
  <div id="intro" style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;z-index:10;">
    <div style="display:inline-flex;align-items:center;gap:12px;margin-bottom:28px;">
      ${logoMarkSvg(32, '#1C1C1C')}
      <span style="font-size:26px;font-weight:500;letter-spacing:-0.025em;color:#1C1C1C;">opencred</span>
    </div>
    <h1 style="margin:0;font-size:68px;font-weight:500;line-height:1.08;letter-spacing:-0.034em;color:#1C1C1C;">
      Check anyone while you scroll.
    </h1>
    <p style="margin:22px 0 0;font-size:24px;line-height:1.45;color:#525252;max-width:740px;">
      Public track records beside names on X, Bluesky, and LinkedIn.
    </p>
  </div>

  <!-- Top Editorial Caption Pill (visible Acts 1–4) -->
  <div id="caption-wrap" style="position:absolute;top:36px;left:0;right:0;display:flex;justify-content:center;z-index:60;opacity:0;">
    <div style="display:inline-flex;align-items:center;gap:10px;height:44px;padding:0 20px;border-radius:999px;background:rgba(255,255,255,0.92);border:1px solid #E4E4E7;box-shadow:0 2px 10px rgba(0,0,0,0.05);font-size:17px;font-weight:500;letter-spacing:-0.015em;color:#1C1C1C;">
      ${logoMarkSvg(18, '#1C1C1C')}
      <span id="caption-text">Quiet rings beside names — hover for the breakdown</span>
    </div>
  </div>

  <!-- Browser Stage (Acts 1, 3, 4) -->
  <div id="browser-stage" style="position:absolute;top:114px;left:340px;width:1240px;height:966px;z-index:20;opacity:0;transform:translate3d(0,80px,0);">
    <div id="browser-shell" style="width:100%;height:100%;background:#FFFFFF;border:1px solid #DFE0E4;border-bottom:none;border-radius:18px 18px 0 0;box-shadow:0 2px 6px rgba(0,0,0,0.04), 0 32px 84px rgba(0,0,0,0.10), 0 10px 26px rgba(0,0,0,0.05);overflow:hidden;display:flex;flex-direction:column;position:relative;">
      <!-- Browser Top Bar -->
      <div style="height:54px;background:#FAFAFA;border-bottom:1px solid #EAEAEF;display:flex;align-items:center;justify-content:space-between;padding:0 20px;flex-shrink:0;position:relative;z-index:30;">
        <div style="display:flex;align-items:center;gap:8px;width:120px;">
          <span style="width:12px;height:12px;border-radius:999px;background:#E2E2E6;display:block;"></span>
          <span style="width:12px;height:12px;border-radius:999px;background:#E2E2E6;display:block;"></span>
          <span style="width:12px;height:12px;border-radius:999px;background:#E2E2E6;display:block;"></span>
        </div>
        <div style="height:32px;min-width:340px;padding:0 18px;border-radius:999px;background:#F1F1F3;border:1px solid #E7E7EB;display:flex;align-items:center;justify-content:center;gap:7px;font-size:14.5px;color:#52525B;">
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none"><rect x="3" y="7" width="10" height="7" rx="1.6" stroke="#8A8A93" stroke-width="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke="#8A8A93" stroke-width="1.5"/></svg>
          <span id="browser-url">x.com/home</span>
        </div>
        <div style="display:flex;align-items:center;justify-content:flex-end;width:120px;">
          <div id="toolbar-btn" style="width:34px;height:34px;border-radius:8px;display:flex;align-items:center;justify-content:center;">
            <img src="${ICON_128_URI}" style="width:22px;height:22px;border-radius:5px;display:block;" alt=""/>
          </div>
        </div>
      </div>

      <!-- Feed Viewport -->
      <div style="flex:1;position:relative;overflow:hidden;background:#FFFFFF;">
        <!-- X Feed -->
        <div id="feed-x" style="position:absolute;inset:0;background:#FFFFFF;opacity:1;">
          <div style="display:flex;height:52px;border-bottom:1px solid #EFEFEF;background:#FFFFFF;position:relative;z-index:5;">
            <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;">
              <span style="padding-bottom:11px;font-size:16px;font-weight:600;color:#1C1C1C;">For you</span>
              <span style="height:3px;width:62px;border-radius:2px;background:#1D9BF0;"></span>
            </div>
            <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;">
              <span style="padding-bottom:14px;font-size:16px;color:#737373;">Following</span>
            </div>
          </div>
          <div style="position:relative;overflow:hidden;height:860px;">
            <div id="x-scroll-inner" style="position:relative;transform:translate3d(0,0,0);">
              ${renderXFeed}
              <!-- Elon Hover Inspector anchored directly above Elon's pill inside scroll space -->
              <div id="elon-insp-wrap" style="position:absolute;top:128px;left:208px;z-index:25;opacity:0;transform:translate3d(0,10px,0) scale(0.96);transform-origin:bottom left;">
                ${hoverInspectorHtml('elon-musk', 'elon-insp', { width: 268 })}
              </div>
            </div>
          </div>
        </div>

        <!-- Bluesky Feed -->
        <div id="feed-bsky" style="position:absolute;inset:0;background:#FFFFFF;opacity:0;pointer-events:none;">
          <div style="display:flex;height:52px;border-bottom:1px solid #E8EDF2;">
            <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;">
              <span style="padding-bottom:14px;font-size:16px;color:#737373;">Discover</span>
            </div>
            <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;">
              <span style="padding-bottom:11px;font-size:16px;font-weight:600;color:#1C1C1C;">Following</span>
              <span style="height:3px;width:74px;border-radius:2px;background:#0085FF;"></span>
            </div>
          </div>
          <div style="position:relative;">
            ${renderBskyFeed}
            <div id="gary-insp-wrap" style="position:absolute;top:244px;left:186px;z-index:25;opacity:0;transform:translate3d(0,-8px,0) scale(0.96);transform-origin:top left;">
              ${hoverInspectorHtml('gary-marcus', 'gary-insp', { width: 256 })}
            </div>
          </div>
        </div>

        <!-- LinkedIn Feed -->
        <div id="feed-li" style="position:absolute;inset:0;background:#F4F2EE;opacity:0;pointer-events:none;">
          ${renderLiFeed}
        </div>
      </div>

      <!-- Real Extension Popup (Act 4) -->
      <div id="popup-wrap" style="position:absolute;top:62px;right:20px;width:368px;border-radius:14px;overflow:hidden;border:1px solid rgba(0,0,0,0.12);box-shadow:0 4px 10px rgba(0,0,0,0.08), 0 28px 64px rgba(0,0,0,0.22);z-index:45;background:#FFFFFF;opacity:0;transform:translate3d(0,-10px,0) scale(0.96);transform-origin:top right;">
        <img src="${ext.popupUri}" style="width:100%;height:auto;display:block;" alt=""/>
      </div>
    </div>
  </div>

  <!-- Act 2: Deep View Backdrop + Real Captured Deep View Modal -->
  <div id="dv-backdrop" style="position:absolute;inset:0;background:rgba(15,23,42,0.24);backdrop-filter:blur(7px);z-index:40;opacity:0;"></div>
  <div id="dv-wrap" style="position:absolute;left:${dvLeft}px;top:${dvTop}px;width:${dvW}px;height:${dvH}px;border-radius:16px;overflow:hidden;border:1px solid rgba(0,0,0,0.10);box-shadow:0 4px 12px rgba(0,0,0,0.06), 0 36px 96px rgba(0,0,0,0.22);z-index:50;background:#FFFFFF;opacity:0;transform:scale(0.95) translate3d(0,16px,0);">
    <img id="dv-img-1" src="${ext.dvClaim1Uri}" style="position:absolute;inset:0;width:100%;height:100%;display:block;opacity:1;" alt=""/>
    <img id="dv-img-2" src="${ext.dvClaim2Uri}" style="position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;" alt=""/>
  </div>

  <!-- Act 5: Closing Horizon Signature -->
  <div id="outro" style="position:absolute;inset:0;background:#151C25;z-index:80;opacity:0;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;">
    <img id="outro-sky" src="${SKY_WEBP_URI}" style="position:absolute;inset:-24px;width:calc(100% + 48px);height:calc(100% + 48px);object-fit:cover;object-position:center 38%;opacity:0.54;transform:translate3d(0,18px,0);" alt=""/>
    <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(21,28,37,0.34) 0%, rgba(21,28,37,0.62) 55%, rgba(21,28,37,0.92) 100%);"></div>
    <div id="outro-content" style="position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;">
      <div style="display:inline-flex;align-items:center;gap:18px;">
        ${logoMarkSvg(58, '#FFFFFF')}
        <span style="font-size:74px;font-weight:500;letter-spacing:-0.034em;line-height:1;color:#FFFFFF;">opencred</span>
      </div>
      <p style="margin:24px 0 0;font-size:25px;line-height:1.45;color:rgba(255,255,255,0.84);max-width:860px;">
        Public track records beside names on X, Bluesky, and LinkedIn.
      </p>
      <div style="margin-top:34px;display:flex;align-items:center;gap:16px;font-size:17px;color:rgba(255,255,255,0.68);">
        <span style="color:#FFFFFF;font-weight:500;">opencred.ai</span>
        <span>·</span>
        <span>Free &amp; open source</span>
        <span>·</span>
        <span class="mono" style="font-size:15.5px;">MIT + CC BY 4.0</span>
      </div>
    </div>
  </div>

  <!-- Crisp Animated Cursor + Click Ripple -->
  <div id="click-ripple" style="position:absolute;left:0;top:0;width:44px;height:44px;margin-left:-22px;margin-top:-22px;border-radius:999px;border:2px solid #1C1C1C;opacity:0;transform:scale(0.3);z-index:75;pointer-events:none;"></div>
  <div id="cursor" style="position:absolute;left:1380px;top:860px;z-index:76;opacity:0;pointer-events:none;transform-origin:top left;">
    <svg width="28" height="34" viewBox="0 0 22 26" fill="none" style="filter:drop-shadow(0 3px 6px rgba(0,0,0,0.32))">
      <path d="M2.5 2.2L2.5 19.6L7.1 15.3L10.3 22.1L13.1 20.8L9.9 14.1L16.3 14.1L2.5 2.2Z" fill="#111111" stroke="#FFFFFF" stroke-width="1.65" stroke-linejoin="round"/>
    </svg>
  </div>

<script>
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const inv = (t, a, b) => clamp((t - a) / (b - a));
  const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x), 3);
  const easeInOutCubic = (x) => {
    const c = clamp(x);
    return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
  };
  const easeOutExpo = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(x)));
  const lerp = (a, b, t) => a + (b - a) * t;

  const $ = (id) => document.getElementById(id);

  // Measure real screen coordinates of key interactive targets once loaded
  const elonPillRect = $('elon-pill').getBoundingClientRect();
  const garyPillRect = $('gary-pill').getBoundingClientRect();
  const toolbarRect = $('toolbar-btn').getBoundingClientRect();

  // Note: browser-stage starts with translateY(80px), so subtract 80 to get settled stage coordinates
  const STAGE_OFFSET_Y = 80;
  const SCROLL_Y_TARGET = 58; // subtle gentle scroll down on X feed

  const P_ELON_RING = {
    x: elonPillRect.left + 12,
    y: elonPillRect.top - STAGE_OFFSET_Y - SCROLL_Y_TARGET + 13,
  };
  const P_ELON_CLAIMS = {
    x: 340 + 208 + 205, // right over "94 claims >" inside elon-insp
    y: 114 + 54 + 52 + 128 - SCROLL_Y_TARGET + 48,
  };
  const P_DV_CLAIM2 = { x: ${claim2TargetX}, y: ${claim2TargetY} };
  const P_GARY_RING = {
    x: garyPillRect.left + 12,
    y: garyPillRect.top - STAGE_OFFSET_Y + 13,
  };
  const P_TOOLBAR = {
    x: toolbarRect.left + toolbarRect.width / 2,
    y: toolbarRect.top - STAGE_OFFSET_Y + toolbarRect.height / 2,
  };

  function setCursorAt(x, y, opacity, scale = 1) {
    const el = $('cursor');
    el.style.left = x.toFixed(1) + 'px';
    el.style.top = y.toFixed(1) + 'px';
    el.style.opacity = opacity.toFixed(3);
    el.style.transform = 'scale(' + scale.toFixed(3) + ')';
  }

  function setRipple(x, y, progress) {
    const el = $('click-ripple');
    if (progress <= 0 || progress >= 1) {
      el.style.opacity = '0';
      return;
    }
    const e = easeOutCubic(progress);
    el.style.left = x.toFixed(1) + 'px';
    el.style.top = y.toFixed(1) + 'px';
    el.style.opacity = ((1 - e) * 0.55).toFixed(3);
    el.style.transform = 'scale(' + lerp(0.35, 1.35, e).toFixed(3) + ')';
  }

  function setPillBloom(pillId, numId, t) {
    const e = easeOutCubic(t);
    const pill = $(pillId);
    const num = $(numId);
    pill.style.paddingLeft = lerp(0, 6, e).toFixed(2) + 'px';
    pill.style.paddingRight = lerp(0, 9, e).toFixed(2) + 'px';
    pill.style.backgroundColor = 'rgba(255,255,255,' + e.toFixed(3) + ')';
    pill.style.boxShadow =
      'inset 0 0 0 1px rgba(223,223,227,' + e.toFixed(3) + '), 0 2px 6px rgba(0,0,0,' + (0.09 * e).toFixed(3) + ')';
    num.style.width = lerp(0, 21, e).toFixed(2) + 'px';
    num.style.marginLeft = lerp(0, 6, e).toFixed(2) + 'px';
    num.style.opacity = e.toFixed(3);
  }

  window.__setTime = (t) => {
    // 1. ACT 0: Intro (0.0 -> 2.5s)
    const introIn = easeOutExpo(inv(t, 0.1, 0.95));
    const introOut = easeInOutCubic(inv(t, 1.85, 2.45));
    $('intro').style.opacity = (introIn * (1 - introOut)).toFixed(3);
    $('intro').style.transform = 'translate3d(0,' + (lerp(18, 0, introIn) + lerp(0, -34, introOut)).toFixed(2) + 'px,0)';

    // 2. Browser stage entrance (2.15 -> 2.95s) & outro fade (22.8 -> 23.4s)
    const stageIn = easeOutExpo(inv(t, 2.1, 2.95));
    const outroIn = easeInOutCubic(inv(t, 22.8, 23.5));
    $('browser-stage').style.opacity = (stageIn * (1 - outroIn)).toFixed(3);
    $('browser-stage').style.transform = 'translate3d(0,' + lerp(80, 0, stageIn).toFixed(2) + 'px,0)';

    // Top caption pill
    const capAlpha = easeOutCubic(inv(t, 2.4, 2.9)) * (1 - outroIn);
    $('caption-wrap').style.opacity = capAlpha.toFixed(3);
    if (t < 8.1) {
      $('caption-text').textContent = 'Quiet rings beside names — hover for the breakdown';
    } else if (t < 15.6) {
      $('caption-text').textContent = 'Click any ring to open verbatim quotes and primary sources';
    } else if (t < 19.9) {
      $('caption-text').textContent = 'Works natively across X, Bluesky, and LinkedIn';
    } else {
      $('caption-text').textContent = 'Search anyone. Toggle any site from the toolbar.';
    }

    // 3. ACT 1: X Feed Scroll + Hover Elon (2.5 -> 8.2s)
    const xScroll = easeInOutCubic(inv(t, 2.6, 4.1)) * SCROLL_Y_TARGET;
    $('x-scroll-inner').style.transform = 'translate3d(0,' + (-xScroll).toFixed(2) + 'px,0)';

    const elonHoverIn = inv(t, 4.85, 5.25);
    const elonHoverOut = inv(t, 8.15, 8.35);
    const elonHover = clamp(elonHoverIn - elonHoverOut);
    setPillBloom('elon-pill', 'elon-pill-num', elonHover);

    const elonInspE = easeOutExpo(elonHover);
    $('elon-insp-wrap').style.opacity = elonInspE.toFixed(3);
    $('elon-insp-wrap').style.transform =
      'translate3d(0,' + lerp(10, 0, elonInspE).toFixed(2) + 'px,0) scale(' + lerp(0.96, 1, elonInspE).toFixed(4) + ')';
    $('elon-row').style.backgroundColor = elonHover > 0.1 ? '#FAFAFB' : '#FFFFFF';
    $('elon-insp-head').style.backgroundColor = t >= 7.55 && t <= 8.2 ? '#F4F4F6' : '#FFFFFF';

    // 4. ACT 2: Deep View Open & Claim Switch (8.2 -> 15.7s)
    const dvOpen = easeOutExpo(inv(t, 8.2, 8.75));
    const dvClose = easeInOutCubic(inv(t, 15.1, 15.65));
    const dvVis = clamp(dvOpen * (1 - dvClose));
    $('dv-backdrop').style.opacity = dvVis.toFixed(3);
    $('dv-wrap').style.opacity = dvVis.toFixed(3);
    const dvScaleAnim = lerp(0.955, 1, dvOpen) * lerp(1, 0.97, dvClose);
    const dvYAnim = lerp(16, 0, dvOpen) + lerp(0, 10, dvClose);
    $('dv-wrap').style.transform = 'translate3d(0,' + dvYAnim.toFixed(2) + 'px,0) scale(' + dvScaleAnim.toFixed(4) + ')';

    const claimSwitch = easeInOutCubic(inv(t, 12.28, 12.52));
    $('dv-img-1').style.opacity = (1 - claimSwitch).toFixed(3);
    $('dv-img-2').style.opacity = claimSwitch.toFixed(3);

    // 5. ACT 3: Platform switching (X -> Bluesky @ 15.7s, Bluesky -> LinkedIn @ 18.1s)
    const toBsky = easeInOutCubic(inv(t, 15.65, 16.05));
    const toLi = easeInOutCubic(inv(t, 18.05, 18.45));
    $('feed-x').style.opacity = (1 - toBsky).toFixed(3);
    $('feed-bsky').style.opacity = (toBsky * (1 - toLi)).toFixed(3);
    $('feed-li').style.opacity = toLi.toFixed(3);

    if (t < 15.85) {
      $('browser-url').textContent = 'x.com/home';
    } else if (t < 18.25) {
      $('browser-url').textContent = 'bsky.app';
    } else {
      $('browser-url').textContent = 'linkedin.com/feed';
    }

    // Gary Marcus hover on Bluesky (16.55 -> 18.0s)
    const garyHoverIn = inv(t, 16.55, 16.92);
    const garyHoverOut = inv(t, 17.85, 18.1);
    const garyHover = clamp(garyHoverIn - garyHoverOut);
    setPillBloom('gary-pill', 'gary-pill-num', garyHover);
    const garyE = easeOutExpo(garyHover);
    $('gary-insp-wrap').style.opacity = garyE.toFixed(3);
    $('gary-insp-wrap').style.transform =
      'translate3d(0,' + lerp(-8, 0, garyE).toFixed(2) + 'px,0) scale(' + lerp(0.96, 1, garyE).toFixed(4) + ')';
    $('gary-row').style.backgroundColor = garyHover > 0.1 ? '#FAFAFB' : '#FFFFFF';

    // 6. ACT 4: Toolbar Popup on LinkedIn (20.6 -> 22.8s)
    const popIn = easeOutExpo(inv(t, 20.65, 21.05));
    $('popup-wrap').style.opacity = (popIn * (1 - outroIn)).toFixed(3);
    $('popup-wrap').style.transform =
      'translate3d(0,' + lerp(-10, 0, popIn).toFixed(2) + 'px,0) scale(' + lerp(0.955, 1, popIn).toFixed(4) + ')';
    const tbBtn = $('toolbar-btn');
    if (t >= 20.6 && t < 23.0) {
      tbBtn.style.background = '#E8E8ED';
      tbBtn.style.boxShadow = 'inset 0 0 0 1px #D4D4DA';
    } else {
      tbBtn.style.background = 'transparent';
      tbBtn.style.boxShadow = 'none';
    }

    // 7. ACT 5: Closing Horizon Signature (22.8 -> 25.5s)
    $('outro').style.opacity = outroIn.toFixed(3);
    const skyDrift = lerp(18, -8, inv(t, 22.8, 25.5));
    $('outro-sky').style.transform = 'translate3d(0,' + skyDrift.toFixed(2) + 'px,0)';
    const outroTextIn = easeOutExpo(inv(t, 23.1, 24.0));
    $('outro-content').style.opacity = outroTextIn.toFixed(3);
    $('outro-content').style.transform = 'translate3d(0,' + lerp(16, 0, outroTextIn).toFixed(2) + 'px,0)';

    // 8. Cursor choreography + click ripples
    let cx = 1360, cy = 880, cop = 0, cscale = 1;
    let rippleX = 0, rippleY = 0, rippleP = 0;

    if (t >= 3.5 && t < 7.1) {
      // Glide to Elon's 58 ring
      const p = easeInOutCubic(inv(t, 3.6, 4.85));
      cx = lerp(1360, P_ELON_RING.x, p);
      cy = lerp(860, P_ELON_RING.y, p) - Math.sin(p * Math.PI) * 32;
      cop = easeOutCubic(inv(t, 3.55, 3.9));
    } else if (t >= 7.1 && t < 8.4) {
      // Glide up to "94 claims >" and click at 8.05s
      const p = easeInOutCubic(inv(t, 7.15, 7.85));
      cx = lerp(P_ELON_RING.x, P_ELON_CLAIMS.x, p);
      cy = lerp(P_ELON_RING.y, P_ELON_CLAIMS.y, p);
      cop = 1;
      if (t >= 7.98 && t <= 8.2) {
        cscale = t < 8.08 ? lerp(1, 0.86, inv(t, 7.98, 8.08)) : lerp(0.86, 1, inv(t, 8.08, 8.2));
      }
      if (t >= 8.02 && t <= 8.42) {
        rippleX = P_ELON_CLAIMS.x;
        rippleY = P_ELON_CLAIMS.y;
        rippleP = inv(t, 8.02, 8.42);
      }
    } else if (t >= 8.4 && t < 11.2) {
      // Gently park/fade cursor while reading Deep View claim 1
      cx = P_ELON_CLAIMS.x;
      cy = P_ELON_CLAIMS.y;
      cop = 1 - easeOutCubic(inv(t, 8.4, 8.9));
    } else if (t >= 11.2 && t < 13.0) {
      // Glide to second claim in Deep View sidebar & click at 12.22s
      const p = easeInOutCubic(inv(t, 11.25, 12.05));
      cx = lerp(740, P_DV_CLAIM2.x, p);
      cy = lerp(620, P_DV_CLAIM2.y, p);
      cop = easeOutCubic(inv(t, 11.2, 11.5)) * (1 - easeOutCubic(inv(t, 12.6, 13.0)));
      if (t >= 12.14 && t <= 12.36) {
        cscale = t < 12.24 ? lerp(1, 0.86, inv(t, 12.14, 12.24)) : lerp(0.86, 1, inv(t, 12.24, 12.36));
      }
      if (t >= 12.18 && t <= 12.58) {
        rippleX = P_DV_CLAIM2.x;
        rippleY = P_DV_CLAIM2.y;
        rippleP = inv(t, 12.18, 12.58);
      }
    } else if (t >= 15.9 && t < 19.6) {
      // Glide to Gary Marcus's 81 ring on Bluesky
      const p = easeInOutCubic(inv(t, 15.95, 16.58));
      cx = lerp(920, P_GARY_RING.x, p);
      cy = lerp(520, P_GARY_RING.y, p);
      cop = easeOutCubic(inv(t, 15.9, 16.2)) * (1 - easeOutCubic(inv(t, 18.0, 18.35)));
    } else if (t >= 19.6 && t < 22.8) {
      // Glide up to Chrome toolbar opencred icon & click at 20.55s
      const p = easeInOutCubic(inv(t, 19.65, 20.42));
      cx = lerp(1120, P_TOOLBAR.x, p);
      cy = lerp(460, P_TOOLBAR.y, p) - Math.sin(p * Math.PI) * 24;
      cop = easeOutCubic(inv(t, 19.6, 19.9)) * (1 - easeOutCubic(inv(t, 21.1, 21.6)));
      if (t >= 20.48 && t <= 20.72) {
        cscale = t < 20.58 ? lerp(1, 0.86, inv(t, 20.48, 20.58)) : lerp(0.86, 1, inv(t, 20.58, 20.72));
      }
      if (t >= 20.52 && t <= 20.92) {
        rippleX = P_TOOLBAR.x;
        rippleY = P_TOOLBAR.y;
        rippleP = inv(t, 20.52, 20.92);
      }
    }

    setCursorAt(cx, cy, cop * (1 - outroIn), cscale);
    setRipple(rippleX, rippleY, rippleP);
  };
</script>
</body>
</html>`;
}

// ------------------------------------------------------------------ main encoder

async function main() {
  console.log('1/3 Capturing real extension Deep View (2 claims) + LinkedIn Popup at 2x Retina...');
  const ext = await captureExtensionScreens();

  console.log(`2/3 Rendering ${TOTAL_FRAMES} frames at ${WIDTH}x${HEIGHT} ${FPS}fps -> MP4...`);
  const outPath = path.join(STORE_DIR, 'opencred-store-demo-1080p.mp4');
  fs.mkdirSync(STORE_DIR, { recursive: true });

  const browser = await chromium.launch({ channel: 'chromium', headless: true });
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.setContent(buildVideoSceneHtml(ext), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await sleep(200);

  const cdp = await ctx.newCDPSession(page);

  const ffmpeg = spawn(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-vcodec',
      'png',
      '-r',
      String(FPS),
      '-i',
      '-',
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '15',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      outPath,
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );

  const ffmpegDone = new Promise((resolve, reject) => {
    ffmpeg.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
    ffmpeg.on('error', reject);
  });

  const t0 = Date.now();
  try {
    for (let f = 0; f < TOTAL_FRAMES; f += 1) {
      const timeSec = f / FPS;
      await page.evaluate((ts) => window.__setTime(ts), timeSec);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const buf = Buffer.from(data, 'base64');
      if (!ffmpeg.stdin.write(buf)) {
        await new Promise((resolve) => ffmpeg.stdin.once('drain', resolve));
      }
      if ((f + 1) % 300 === 0 || f === TOTAL_FRAMES - 1) {
        const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`  frame ${f + 1}/${TOTAL_FRAMES} (${timeSec.toFixed(1)}s) [${elapsed}s elapsed]`);
      }
    }
    ffmpeg.stdin.end();
    await ffmpegDone;
  } finally {
    await cdp.detach().catch(() => {});
    await browser.close();
  }

  const stat = fs.statSync(outPath);
  console.log(`3/3 Done! ${outPath} (${(stat.size / 1024 / 1024).toFixed(2)} MB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
