#!/usr/bin/env node
/**
 * Renders Chrome Web Store screenshots (1280x800, 4 slides) and promotional tiles
 * (440x280 small, 1400x560 marquee) at 2x Retina and outputs exact 24-bit RGB PNGs.
 *
 * Uses:
 * - Real verified posts from web/src/app/featured-posts.ts
 * - Real public records from web/src/data/subjects.json
 * - Real avatars from web/public/avatars/
 * - Real built Chrome extension UI (Deep View & Toolbar Popup) from extension/.output/chrome-mv3/
 *
 * Usage:
 *   NODE_PATH=/path/to/playwright/node_modules node extension/scripts/render-store-assets.mjs
 */
import { execFileSync } from 'node:child_process';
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

if (!fs.existsSync(path.join(BUILD_DIR, 'manifest.json'))) {
  console.error(`Missing extension build at ${BUILD_DIR}. Run "bun run build" first.`);
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// ------------------------------------------------------------------ assets & data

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
    ? `@font-face {
  font-family: "Inter";
  font-style: normal;
  font-weight: 100 900;
  font-display: block;
  src: url("${dataUri(INTER_WOFF2, 'font/woff2')}") format("woff2");
}`
    : `@font-face {
  font-family: "Inter";
  font-style: normal;
  font-weight: 400;
  src: url("${dataUri(path.join(WEB_DIR, 'src/app/api/og/fonts/Inter-Regular.ttf'), 'font/ttf')}") format("truetype");
}
@font-face {
  font-family: "Inter";
  font-style: normal;
  font-weight: 500 700;
  src: url("${dataUri(path.join(WEB_DIR, 'src/app/api/og/fonts/Inter-Medium.ttf'), 'font/ttf')}") format("truetype");
}`
}
${
  GEIST_MONO_WOFF2
    ? `@font-face {
  font-family: "Geist Mono";
  font-style: normal;
  font-weight: 100 900;
  font-display: block;
  src: url("${dataUri(GEIST_MONO_WOFF2, 'font/woff2')}") format("woff2");
}`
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

// ------------------------------------------------------------------ shared SVG helpers

function scoreColor(score, dark = false) {
  if (score >= 75) return dark ? '#22C55E' : '#18794E';
  if (score >= 65) return dark ? '#A1A1AA' : '#737373';
  return dark ? '#F59E0B' : '#C87D28';
}

function subScoreColor(score, dark = false) {
  if (score >= 75) return dark ? '#34D399' : '#18794E';
  if (score >= 60) return dark ? '#E4E4E7' : '#1C1C1C';
  return dark ? '#F59E0B' : '#C87D28';
}

function scorePiePath(score) {
  const share = Math.max(0.06, Math.min(0.999, score / 100));
  const angle = share * 2 * Math.PI;
  const x = Math.round((7 + 3.5 * Math.sin(angle)) * 100) / 100;
  const y = Math.round((7 - 3.5 * Math.cos(angle)) * 100) / 100;
  return `M7 7V3.5A3.5 3.5 0 ${share > 0.5 ? 1 : 0} 1 ${x} ${y}Z`;
}

function scoreRingSvg(score, size = 15, { dark = false, confidence = 'high' } = {}) {
  const color = scoreColor(score, dark);
  const isMedium = confidence === 'medium';
  return `<svg width="${size}" height="${size}" viewBox="0 0 14 14" fill="none" style="flex-shrink:0;display:block">
    <circle cx="7" cy="7" r="5.5" fill="none" stroke="${color}" stroke-width="1.5" ${
      isMedium ? 'pathLength="16" stroke-dasharray="1.15 0.85" stroke-dashoffset="0.5" stroke-opacity="0.9"' : ''
    }/>
    <path d="${scorePiePath(score)}" fill="${color}" ${isMedium ? 'fill-opacity="0.82"' : ''}/>
  </svg>`;
}

function logoMarkSvg(size = 20, color = '#1C1C1C') {
  return `<svg width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" style="flex-shrink:0;display:block">
    <circle cx="10" cy="10" r="8.25" fill="none" stroke="${color}" stroke-width="1.65"/>
    <path d="M10 10V4.5A5.5 5.5 0 1 1 6.2 14Z" fill="${color}"/>
  </svg>`;
}

const X_ICON = (size = 12, color = '#1C1C1C') =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" style="flex-shrink:0"><path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" fill="${color}"/></svg>`;

const BSKY_ICON = (size = 13, color = '#1C1C1C') =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" style="flex-shrink:0"><path d="M12 10.8c-1.087-2.114-4.046-6.053-6.798-7.995C2.566.944 1.561 1.266.902 1.565.139 1.908 0 3.08 0 3.768c0 .69.378 5.65.624 6.479.815 2.736 3.713 3.66 6.383 3.364.136-.02.275-.039.415-.056-.138.022-.276.04-.415.056-3.912.58-7.387 2.005-2.83 7.078 5.013 5.19 6.87-1.113 7.823-4.308.953 3.195 2.05 9.271 7.733 4.308 4.267-4.308 1.172-6.498-2.74-7.078a8.741 8.741 0 01-.415-.056c.14.017.279.036.415.056 2.67.297 5.568-.628 6.383-3.364.246-.828.624-5.79.624-6.478 0-.69-.139-1.861-.902-2.206-.659-.298-1.664-.62-4.3 1.24C16.046 4.748 13.087 8.687 12 10.8Z" fill="${color}"/></svg>`;

const LI_ICON = (size = 12, color = '#1C1C1C') =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" style="flex-shrink:0"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" fill="${color}"/></svg>`;

const X_VERIFIED = (size = 15) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 22 22" fill="none" style="flex-shrink:0"><path d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z" fill="#1D9BF0"/></svg>`;

const CHEV_RIGHT = (size = 12, color = '#8A8A8A') =>
  `<svg width="${size}" height="${size}" viewBox="0 0 12 12" fill="none" style="flex-shrink:0"><path d="M4.5 2.5L8 6L4.5 9.5" stroke="${color}" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const CURSOR_SVG = `<svg width="22" height="26" viewBox="0 0 22 26" fill="none" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,0.28))">
  <path d="M2.5 2.2L2.5 19.6L7.1 15.3L10.3 22.1L13.1 20.8L9.9 14.1L16.3 14.1L2.5 2.2Z" fill="#111111" stroke="#FFFFFF" stroke-width="1.75" stroke-linejoin="round"/>
</svg>`;

// Real extension hover inspector card matching extension/src/content/popover.ts
function hoverInspectorHtml(slug, { dark = false, width = 224 } = {}) {
  const s = SUBJECT_BY_SLUG[slug];
  const score = Math.round(s.score);
  const rows = [
    ['Factual', s.sub_scores?.factual?.score],
    ['Promises', s.sub_scores?.promise?.score],
    ['Predictions', s.sub_scores?.prediction?.score],
  ].filter(([, v]) => typeof v === 'number');

  const bg = dark ? '#161618' : '#FFFFFF';
  const border = dark ? 'rgba(255,255,255,0.11)' : '#E4E4E7';
  const hairline = dark ? 'rgba(255,255,255,0.08)' : '#EFEFEF';
  const ink1 = dark ? '#F2F2F2' : '#1C1C1C';
  const ink3 = dark ? '#9A9AA3' : '#6B6B6B';
  const chevColor = dark ? '#7E7E87' : '#8A8A8A';
  const shadow = dark
    ? 'inset 0 1px 0 rgba(255,255,255,0.07), 0 16px 40px rgba(0,0,0,0.55), 0 4px 12px rgba(0,0,0,0.32)'
    : '0 1px 2px rgba(0,0,0,0.04), 0 12px 32px rgba(0,0,0,0.11), 0 2px 8px rgba(0,0,0,0.05)';

  return `
    <div style="width:${width}px;border-radius:12px;overflow:hidden;background:${bg};border:1px solid ${border};box-shadow:${shadow};color:${ink1};font-family:'Inter',sans-serif;">
      <div style="padding:10px 12px;border-bottom:1px solid ${hairline};display:flex;flex-direction:column;gap:6px;">
        <div style="font-size:12.5px;font-weight:600;line-height:1.2;letter-spacing:-0.008em;color:${ink1};">${esc(s.name)}</div>
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <span style="display:inline-flex;align-items:center;gap:6px;">
            ${scoreRingSvg(score, 15, { dark })}
            <span style="font-size:14px;font-weight:600;line-height:18px;font-variant-numeric:tabular-nums;color:${ink1};">${score}</span>
          </span>
          <span style="display:inline-flex;align-items:center;gap:2px;font-size:12px;line-height:16px;color:${ink3};font-variant-numeric:tabular-nums;">
            <span>${s.n_resolved} claims</span>
            ${CHEV_RIGHT(12, chevColor)}
          </span>
        </div>
      </div>
      <div style="padding:8px 12px 10px;display:flex;flex-direction:column;gap:6px;">
        ${rows
          .map(
            ([label, val]) => `
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:12.5px;line-height:18px;">
            <span style="color:${ink3};">${label}</span>
            <span style="font-weight:500;font-variant-numeric:tabular-nums;color:${subScoreColor(Math.round(val), dark)};">${Math.round(val)}</span>
          </div>`,
          )
          .join('')}
      </div>
    </div>
  `;
}

// Browser chrome top bar
function browserTopBarHtml(url, { activeToolbar = false } = {}) {
  return `
    <div style="height:44px;background:#FAFAFA;border-bottom:1px solid #EAEAEF;display:flex;align-items:center;justify-content:space-between;padding:0 16px;flex-shrink:0;">
      <div style="display:flex;align-items:center;gap:7px;width:96px;">
        <span style="width:10px;height:10px;border-radius:999px;background:#E2E2E6;display:block;"></span>
        <span style="width:10px;height:10px;border-radius:999px;background:#E2E2E6;display:block;"></span>
        <span style="width:10px;height:10px;border-radius:999px;background:#E2E2E6;display:block;"></span>
      </div>
      <div style="height:26px;min-width:250px;padding:0 14px;border-radius:999px;background:#F1F1F3;border:1px solid #E7E7EB;display:flex;align-items:center;justify-content:center;gap:6px;font-size:12px;color:#52525B;letter-spacing:-0.005em;">
        <svg width="10" height="10" viewBox="0 0 16 16" fill="none"><rect x="3" y="7" width="10" height="7" rx="1.6" stroke="#8A8A93" stroke-width="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke="#8A8A93" stroke-width="1.5"/></svg>
        <span>${esc(url)}</span>
      </div>
      <div style="display:flex;align-items:center;justify-content:flex-end;gap:8px;width:96px;">
        <div style="width:28px;height:28px;border-radius:7px;display:flex;align-items:center;justify-content:center;${
          activeToolbar
            ? 'background:#EAEAEE;box-shadow:inset 0 0 0 1px #D4D4D9;'
            : 'background:transparent;'
        }">
          <img src="${ICON_128_URI}" style="width:18px;height:18px;border-radius:4px;display:block;" alt="" />
        </div>
      </div>
    </div>
  `;
}

// X action row SVG icons
const X_ACTIONS = (replies, reposts, likes, views) => `
  <div style="display:flex;align-items:center;justify-content:space-between;padding-top:9px;padding-right:28px;font-size:12.5px;line-height:16px;color:#8A8A8A;font-variant-numeric:tabular-nums;">
    <span style="display:inline-flex;align-items:center;gap:5px;"><svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M4 11.5a7.5 7.5 0 0 1 7.5-7h1a7.5 7.5 0 0 1 0 14H11l-5 3v-3.8A7 7 0 0 1 4 11.5z" stroke="#8A8A8A" stroke-width="1.75" stroke-linejoin="round"/></svg>${replies}</span>
    <span style="display:inline-flex;align-items:center;gap:5px;"><svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M7 4L3.5 7.5 7 11M3.5 7.5H16a4 4 0 0 1 4 4V13M17 20l3.5-3.5L17 13M20.5 16.5H8a4 4 0 0 1-4-4V11" stroke="#8A8A8A" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>${reposts}</span>
    <span style="display:inline-flex;align-items:center;gap:5px;"><svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" stroke="#8A8A8A" stroke-width="1.75" stroke-linejoin="round"/></svg>${likes}</span>
    <span style="display:inline-flex;align-items:center;gap:5px;"><svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M5 20V13M10 20V8M15 20V11M20 20V4" stroke="#8A8A8A" stroke-width="1.75" stroke-linecap="round"/></svg>${views}</span>
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M6.5 3.5h11v17L12 16.5l-5.5 4z" stroke="#8A8A8A" stroke-width="1.75" stroke-linejoin="round"/></svg>
  </div>
`;

const BSKY_ACTIONS = (replies, reposts, likes) => `
  <div style="display:flex;align-items:center;justify-content:space-between;padding-top:8px;padding-right:36px;font-size:12px;line-height:16px;color:#6B7280;font-variant-numeric:tabular-nums;">
    <span style="display:inline-flex;align-items:center;gap:5px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M4 11.5a7.5 7.5 0 0 1 7.5-7h1a7.5 7.5 0 0 1 0 14H11l-5 3v-3.8A7 7 0 0 1 4 11.5z" stroke="#6B7280" stroke-width="1.8" stroke-linejoin="round"/></svg>${replies}</span>
    <span style="display:inline-flex;align-items:center;gap:5px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M7 4L3.5 7.5 7 11M3.5 7.5H16a4 4 0 0 1 4 4V13M17 20l3.5-3.5L17 13M20.5 16.5H8a4 4 0 0 1-4-4V11" stroke="#6B7280" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>${reposts}</span>
    <span style="display:inline-flex;align-items:center;gap:5px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" stroke="#6B7280" stroke-width="1.8" stroke-linejoin="round"/></svg>${likes}</span>
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><circle cx="6" cy="12" r="1.5" fill="#6B7280"/><circle cx="12" cy="12" r="1.5" fill="#6B7280"/><circle cx="18" cy="12" r="1.5" fill="#6B7280"/></svg>
  </div>
`;

const BASE_CSS = `
  ${FONT_CSS}
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    font-feature-settings: "cv02", "cv03", "cv04", "cv11";
    -webkit-font-smoothing: antialiased;
    color: #1C1C1C;
    overflow: hidden;
  }
  .mono {
    font-family: "Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  .stage {
    width: 1280px;
    height: 800px;
    position: relative;
    overflow: hidden;
    background: radial-gradient(95% 85% at 50% 0%, #FFFFFF 0%, #F5F5F7 100%);
  }
  .browser-frame {
    background: #FFFFFF;
    border: 1px solid #E2E2E6;
    border-radius: 16px 16px 0 0;
    box-shadow: 0 1px 2px rgba(0,0,0,0.03), 0 24px 64px rgba(0,0,0,0.08), 0 8px 20px rgba(0,0,0,0.04);
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .ring-pill-expanded {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 22px;
    padding: 0 8px 0 5px;
    border-radius: 999px;
    background: #FFFFFF;
    box-shadow: inset 0 0 0 1px #DFDFE3, 0 1px 4px rgba(0,0,0,0.08);
    font-size: 12.5px;
    font-weight: 500;
    color: #1C1C1C;
    font-variant-numeric: tabular-nums;
  }
`;

function wrapDoc(body, extraCss = '') {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>${BASE_CSS}${extraCss}</style>
</head>
<body>${body}</body>
</html>`;
}

// ------------------------------------------------------------------ real extension captures

async function captureRealExtensionComponents() {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opencred-store-ext-'));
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
<style>
  ${FONT_CSS}
  body { font-family: "Inter", sans-serif; margin: 0; background: #fff; color: #1c1c1c; padding: 32px; }
  .name-group { display: inline-flex; align-items: center; gap: 4px; }
</style>
</head>
<body>
  <main>
    <div class="profile">
      <span class="name-group"><h1 dir="auto"><span>Sam Altman</span></h1><div class="badges"></div></span>
      <span class="handle"><span dir="ltr">@sama</span></span>
    </div>
  </main>
</body>
</html>`;

    await context.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith('chrome-extension:')) return route.continue();
      if (route.request().isNavigationRequest() && url === 'https://x.com/sama') {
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

    // 1. Capture REAL Deep View modal (2x Retina) with Sam Altman's real portrait & clean claim c_a102c8a94eb1
    const page = await context.newPage();
    await page.goto('https://x.com/sama', { waitUntil: 'load' });
    await sleep(900);
    await page.click('span[data-opencred-mark="1"]');
    await sleep(1100);

    // Select claim c_a102c8a94eb1 ("each weekday, we will have a livestream..." — Promise, Resolved true, 4 distinct sources)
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

    const boxRes = await cdp.send('Runtime.evaluate', {
      contextId: extWorld.id,
      expression: `(() => {
        const root = chrome.dom.openOrClosedShadowRoot(document.querySelector('[data-opencred-deep-view]'));
        // Inject Inter font inside closed shadow root so Deep View uses exact Inter variable font
        const st = document.createElement('style');
        st.textContent = ${JSON.stringify(FONT_CSS)};
        root.prepend(st);
        const btn = root.querySelector('[data-oc-claim-id="c_a102c8a94eb1"]');
        if (btn) btn.click();
        return true;
      })()`,
      returnByValue: true,
    });
    if (boxRes.exceptionDetails) {
      throw new Error(boxRes.exceptionDetails.exception?.description ?? 'Deep View eval error');
    }
    await sleep(450);

    const rectRes = await cdp.send('Runtime.evaluate', {
      contextId: extWorld.id,
      expression: `(() => {
        const root = chrome.dom.openOrClosedShadowRoot(document.querySelector('[data-opencred-deep-view]'));
        const win = root.querySelector('.oc-window');
        // Wait for avatar image to load
        const r = win.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      })()`,
      returnByValue: true,
    });
    const rect = rectRes.result.value;
    await cdp.detach();

    const deepViewPng = await page.screenshot({
      clip: {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
    });
    const deepViewUri = `data:image/png;base64,${deepViewPng.toString('base64')}`;

    // 2. Capture REAL Toolbar Popup (2x Retina) showing "Active on bsky.app" + "On this page" + 3 switches
    const popupPage = await context.newPage();
    await popupPage.setViewportSize({ width: 308, height: 480 });
    await popupPage.addInitScript(() => {
      const origQuery = chrome.tabs?.query?.bind(chrome.tabs);
      const origSend = chrome.tabs?.sendMessage?.bind(chrome.tabs);
      if (chrome.tabs) {
        chrome.tabs.query = async () => [{ id: 999 }];
        chrome.tabs.sendMessage = async (_id, msg) => {
          if (msg?.type === 'OPENCRED_GET_PAGE_SUBJECTS') {
            return {
              platform: 'bluesky',
              slugs: ['gary-marcus', 'yann-lecun', 'bill-gates'],
            };
          }
          return origSend ? origSend(_id, msg) : undefined;
        };
      }
      void origQuery;
    });
    await popupPage.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: 'load' });
    await popupPage.addStyleTag({ content: FONT_CSS });
    await sleep(500);
    // Blur search input so there is no stray focus border in the clean static shot
    await popupPage.evaluate(() => document.activeElement?.blur());
    await sleep(150);
    const popupPng = await popupPage.locator('.popup-shell').screenshot();
    const popupUri = `data:image/png;base64,${popupPng.toString('base64')}`;

    return {
      deepViewUri,
      deepViewWidth: Math.round(rect.width),
      deepViewHeight: Math.round(rect.height),
      popupUri,
    };
  } finally {
    await context.close();
    fs.rmSync(profileDir, { recursive: true, force: true });
  }
}

// ------------------------------------------------------------------ 5 screenshot compositions

function buildSlide1Html() {
  const posts = [
    {
      slug: 'warren-buffett',
      handle: 'WarrenBuffett',
      date: 'May 2, 2013',
      body: 'Warren is in the house.',
      replies: '11K',
      reposts: '130K',
      likes: '135K',
      views: '12M',
    },
    {
      slug: 'dario-amodei',
      handle: 'DarioAmodei',
      date: 'Sep 23, 2026',
      body: 'As we’ve demonstrated today, humans can collaborate with AI to perform the experiments, validate key results in a few weeks and, if necessary, work with the AI to iterate on what they find.',
      replies: '412',
      reposts: '1.1K',
      likes: '6.8K',
      views: '1.4M',
    },
    {
      slug: 'elon-musk',
      handle: 'elonmusk',
      date: 'Dec 31, 2024',
      body: '𝕏 is the number 1 source of news on Earth.',
      replies: '21K',
      reposts: '38K',
      likes: '312K',
      views: '48M',
      active: true,
    },
    {
      slug: 'nassim-taleb',
      handle: 'nntaleb',
      date: 'Sep 19, 2025',
      body: 'scientists that come up with new ideas & frameworks are more often the experienced ones, not the young as we tend to believe.',
      replies: '318',
      reposts: '1.4K',
      likes: '11K',
      views: '1.9M',
    },
    {
      slug: 'sam-altman',
      handle: 'sama',
      date: 'Dec 4, 2024',
      body: 'each weekday, we will have a livestream with a launch or demo, some big ones and some stocking stuffers.',
      replies: '4.2K',
      reposts: '12K',
      likes: '76K',
      views: '14M',
    },
  ];

  const feedRows = posts
    .map((p) => {
      const s = SUBJECT_BY_SLUG[p.slug];
      const score = Math.round(s.score);
      return `
        <div style="padding:17px 22px;border-bottom:1px solid #EFEFEF;position:relative;${
          p.active ? 'background:#FAFAFB;' : ''
        }">
          <div style="display:flex;align-items:flex-start;gap:12px;">
            <img src="${AVATAR_URI(p.slug)}" style="width:40px;height:40px;border-radius:999px;object-fit:cover;border:1px solid rgba(0,0,0,0.08);flex-shrink:0;" alt="" />
            <div style="flex:1;min-width:0;">
              <div style="display:flex;align-items:center;height:22px;gap:0;">
                <span style="font-size:15px;font-weight:600;color:#1C1C1C;letter-spacing:-0.01em;">${esc(s.name)}</span>
                <span style="margin-left:3px;display:inline-flex;">${X_VERIFIED(16)}</span>
                ${
                  p.active
                    ? `<span style="margin-left:4px;margin-right:5px;position:relative;display:inline-flex;align-items:center;">
                        <span class="ring-pill-expanded">${scoreRingSvg(score, 15)}<span>${score}</span></span>
                        <span style="position:absolute;left:28px;top:11px;z-index:40;">${CURSOR_SVG}</span>
                      </span>`
                    : `<span style="margin-left:4px;margin-right:5px;display:inline-flex;align-items:center;">${scoreRingSvg(score, 15)}</span>`
                }
                <span style="font-size:14px;color:#737373;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">@${esc(p.handle)} · ${esc(p.date)}</span>
              </div>
              <p style="margin:4px 0 0;font-size:15px;line-height:22px;color:#1C1C1C;">${esc(p.body)}</p>
              ${X_ACTIONS(p.replies, p.reposts, p.likes, p.views)}
            </div>
          </div>
        </div>`;
    })
    .join('');

  return wrapDoc(`
    <div class="stage" style="display:flex;">
      <!-- Left Editorial Column -->
      <div style="width:492px;padding:76px 40px 64px 68px;display:flex;flex-direction:column;justify-content:space-between;">
        <div>
          <div style="display:inline-flex;align-items:center;gap:8px;margin-bottom:34px;">
            ${logoMarkSvg(21, '#1C1C1C')}
            <span style="font-size:16.5px;font-weight:500;letter-spacing:-0.02em;color:#1C1C1C;">opencred</span>
          </div>

          <h1 style="margin:0;font-size:44px;font-weight:500;line-height:1.1;letter-spacing:-0.032em;color:#1C1C1C;">
            Check anyone<br/>while you scroll
          </h1>

          <p style="margin:18px 0 0;font-size:16.5px;line-height:1.56;color:#525252;max-width:366px;">
            Public track records beside names on X, Bluesky, and LinkedIn. Hover any ring for the breakdown.
          </p>

          <div style="margin-top:28px;display:flex;flex-wrap:wrap;gap:8px;">
            <span style="display:inline-flex;align-items:center;gap:7px;height:33px;padding:0 13px;border-radius:999px;background:#FFFFFF;border:1px solid #E5E5E7;font-size:13px;font-weight:500;color:#1C1C1C;box-shadow:0 1px 2px rgba(0,0,0,0.03);">
              ${X_ICON(12, '#1C1C1C')}<span>X</span>
            </span>
            <span style="display:inline-flex;align-items:center;gap:7px;height:33px;padding:0 13px;border-radius:999px;background:#FFFFFF;border:1px solid #E5E5E7;font-size:13px;font-weight:500;color:#1C1C1C;box-shadow:0 1px 2px rgba(0,0,0,0.03);">
              ${BSKY_ICON(13, '#1C1C1C')}<span>Bluesky</span>
            </span>
            <span style="display:inline-flex;align-items:center;gap:7px;height:33px;padding:0 13px;border-radius:999px;background:#FFFFFF;border:1px solid #E5E5E7;font-size:13px;font-weight:500;color:#1C1C1C;box-shadow:0 1px 2px rgba(0,0,0,0.03);">
              ${LI_ICON(12, '#1C1C1C')}<span>LinkedIn</span>
            </span>
          </div>
        </div>

        <!-- Quiet score key at bottom-left -->
        <div style="border-top:1px solid #E8E8EB;padding-top:20px;display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;align-items:center;gap:14px;">
            <span style="display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:500;color:#1C1C1C;font-variant-numeric:tabular-nums;">${scoreRingSvg(84, 15)}<span>84</span></span>
            <span style="display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:500;color:#1C1C1C;font-variant-numeric:tabular-nums;">${scoreRingSvg(73, 15)}<span>73</span></span>
            <span style="display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:500;color:#1C1C1C;font-variant-numeric:tabular-nums;">${scoreRingSvg(58, 15)}<span>58</span></span>
          </div>
          <div style="font-size:13px;line-height:1.45;color:#6B6B6B;">
            Public statements only — checked against primary sources.
          </div>
        </div>
      </div>

      <!-- Right Browser Window -->
      <div style="flex:1;padding:48px 56px 0 12px;display:flex;flex-direction:column;position:relative;">
        <div class="browser-frame" style="flex:1;position:relative;">
          ${browserTopBarHtml('x.com/home')}

          <!-- X tabs -->
          <div style="display:flex;height:44px;border-bottom:1px solid #EFEFEF;flex-shrink:0;">
            <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;">
              <span style="padding-bottom:9px;font-size:14px;font-weight:600;color:#1C1C1C;">For you</span>
              <span style="height:2.5px;width:54px;border-radius:2px;background:#1D9BF0;"></span>
            </div>
            <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;">
              <span style="padding-bottom:11.5px;font-size:14px;color:#737373;">Following</span>
            </div>
          </div>

          <div style="flex:1;overflow:hidden;">
            ${feedRows}
          </div>

          <!-- Floating Hover Inspector Card anchored cleanly right above Elon's 58 pill (authentic 8px gap, leaves For you bar, Warren & Elon's quote completely unobstructed) -->
          <div style="position:absolute;top:186px;left:171px;z-index:30;">
            ${hoverInspectorHtml('elon-musk', { width: 228 })}
          </div>
        </div>
      </div>
    </div>
  `);
}

function buildSlide2Html(ext) {
  // Fit the captured real Deep View cleanly inside 1124px wide with generous studio framing
  const maxW = 1124;
  const maxH = 640;
  const scale = Math.min(maxW / ext.deepViewWidth, maxH / ext.deepViewHeight);
  const w = Math.round(ext.deepViewWidth * scale);
  const h = Math.round(ext.deepViewHeight * scale);

  return wrapDoc(`
    <div class="stage" style="display:flex;flex-direction:column;align-items:center;padding:32px 60px 0;">
      <div style="text-align:center;max-width:760px;">
        <h1 style="margin:0;font-size:34px;font-weight:500;line-height:1.15;letter-spacing:-0.028em;color:#1C1C1C;">
          Every score opens to the receipts
        </h1>
        <p style="margin:8px 0 0;font-size:15.5px;line-height:1.5;color:#525252;">
          Click any ring to inspect verbatim quotes, primary sources, and how each claim resolved.
        </p>
      </div>

      <div style="margin-top:24px;width:${w}px;height:${h}px;border-radius:14px;overflow:hidden;border:1px solid rgba(0,0,0,0.09);box-shadow:0 2px 4px rgba(0,0,0,0.04), 0 28px 70px rgba(0,0,0,0.13), 0 8px 22px rgba(0,0,0,0.05);background:#FFFFFF;">
        <img src="${ext.deepViewUri}" style="width:100%;height:100%;display:block;" alt="" />
      </div>
    </div>
  `);
}

function buildSlide3Html() {
  const xPosts = [
    {
      slug: 'warren-buffett',
      handle: 'WarrenBuffett',
      date: 'May 2, 2013',
      body: 'Warren is in the house.',
      replies: '11K',
      reposts: '130K',
      likes: '135K',
      views: '12M',
    },
    {
      slug: 'elon-musk',
      handle: 'elonmusk',
      date: 'Dec 31, 2024',
      body: '𝕏 is the number 1 source of news on Earth.',
      replies: '21K',
      reposts: '38K',
      likes: '312K',
      views: '48M',
    },
    {
      slug: 'dario-amodei',
      handle: 'DarioAmodei',
      date: 'Sep 23, 2026',
      body: 'As we’ve demonstrated today, humans can collaborate with AI to perform the experiments, validate key results in a few weeks and, if necessary, work with the AI to iterate on what they find.',
      replies: '412',
      reposts: '1.1K',
      likes: '6.8K',
      views: '1.4M',
    },
    {
      slug: 'nassim-taleb',
      handle: 'nntaleb',
      date: 'Sep 19, 2025',
      body: 'scientists that come up with new ideas & frameworks are more often the experienced ones, not the young as we tend to believe.',
      replies: '318',
      reposts: '1.4K',
      likes: '11K',
      views: '1.9M',
    },
  ];

  const bskyPosts = [
    {
      slug: 'yann-lecun',
      handle: 'yann-lecun.bsky.social',
      date: 'Dec 2, 2024',
      body: "The total distance flown passengers on US airlines since the last crash is 2.3 light-years. That's about 2.2*10^13 km. The last crash was on Feb 12, 2009.",
      replies: '4',
      reposts: '8',
      likes: '161',
    },
    {
      slug: 'gary-marcus',
      handle: 'garymarcus.bsky.social',
      date: 'Aug 18, 2026',
      body: 'Breaking: Young adults are now more concerned about AI than enthusiastic. via @pewresearch.org',
      replies: '10',
      reposts: '24',
      likes: '73',
      active: true,
    },
    {
      slug: 'bill-gates',
      handle: 'billgates.bsky.social',
      date: 'Oct 29, 2025',
      body: 'Climate change is one of the most serious challenges we face, and I’m committed as ever to supporting breakthroughs that will help the world reach net-zero.',
      replies: '137',
      reposts: '38',
      likes: '278',
    },
    {
      slug: 'rodney-brooks',
      handle: 'rodneyabrooks.bsky.social',
      date: 'Jul 22, 2026',
      body: "Report from Tesla's earnings call today. The magical-thinking promises about Optimus have caused so many others to pile on to the humanoid in the sky dream.",
      replies: '0',
      reposts: '3',
      likes: '30',
    },
  ];

  const liPosts = [
    {
      slug: 'satya-nadella',
      headline: 'Chairman and CEO at Microsoft',
      degree: '3rd+',
      date: 'Nov 24, 2026',
      body: "Outcome per dollar is the frontier. We're advancing it at every layer: FLOPs-efficient pretraining (MAI Base 2), long RL climbs (Rocket), and token-efficient models.",
    },
    {
      slug: 'bill-gates',
      headline: 'Co-founder, Microsoft · Chair, Gates Foundation',
      degree: '3rd+',
      date: 'Jul 1, 2022',
      body: "Whether you're a recent grad or a college dropout, I'm sure your resume looks a lot better than mine did 48 years ago.",
    },
    {
      slug: 'ray-dalio',
      headline: 'Founder, CIO Mentor & Member of the Bridgewater Board',
      degree: '3rd+',
      date: 'Dec 2020',
      body: 'When one is in late Stage 5 (like the US is now) the biggest question is how much the system will bend before it breaks.',
    },
    {
      slug: 'yann-lecun',
      headline: 'Co-founder, AMI Labs · Professor at NYU',
      degree: '2nd',
      date: 'Mar 10, 2026',
      body: "We just completed our seed round: $1.03B / 890M€, one of the largest seeds ever, probably the largest for a European company. We're hiring!",
    },
  ];

  const cardShell = (icon, domain, content, bg = '#FFFFFF', extra = '') => `
    <div style="flex:1;min-width:0;border-radius:16px 16px 0 0;border:1px solid #E2E2E6;border-bottom:none;background:${bg};box-shadow:0 1px 2px rgba(0,0,0,0.03), 0 18px 44px rgba(0,0,0,0.07);overflow:hidden;display:flex;flex-direction:column;position:relative;">
      <div style="height:40px;background:#FAFAFA;border-bottom:1px solid #ECECEE;padding:0 15px;display:flex;align-items:center;justify-content:space-between;flex-shrink:0;">
        <span style="display:inline-flex;align-items:center;gap:7px;font-size:12.5px;font-weight:500;color:#1C1C1C;">
          ${icon}<span>${domain}</span>
        </span>
        <span style="display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:#6B6B6B;">
          <span style="width:6px;height:6px;border-radius:999px;background:#18794E;"></span>Active
        </span>
      </div>
      <div style="flex:1;overflow:hidden;position:relative;">
        ${content}
      </div>
      ${extra}
    </div>
  `;

  const xContent = xPosts
    .map((p) => {
      const s = SUBJECT_BY_SLUG[p.slug];
      const sc = Math.round(s.score);
      return `<div style="padding:14px 15px;border-bottom:1px solid #EFEFEF;">
        <div style="display:flex;align-items:flex-start;gap:10px;">
          <img src="${AVATAR_URI(p.slug)}" style="width:34px;height:34px;border-radius:999px;object-fit:cover;border:1px solid rgba(0,0,0,0.08);flex-shrink:0;" alt=""/>
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;gap:3px;min-width:0;">
              <span style="font-size:13.5px;font-weight:600;color:#1C1C1C;white-space:nowrap;">${esc(s.name)}</span>
              ${X_VERIFIED(14)}
              <span style="margin-left:1px;display:inline-flex;">${scoreRingSvg(sc, 14)}</span>
              <span style="font-size:12.5px;color:#737373;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-left:2px;">@${esc(p.handle)}</span>
            </div>
            <p style="margin:3px 0 0;font-size:13px;line-height:18.5px;color:#1C1C1C;">${esc(p.body)}</p>
            <div style="display:flex;align-items:center;justify-content:space-between;padding-top:7px;padding-right:18px;font-size:11.5px;color:#8A8A8A;font-variant-numeric:tabular-nums;">
              <span>${p.replies} replies</span><span>${p.reposts} reposts</span><span>${p.likes} likes</span>
            </div>
          </div>
        </div>
      </div>`;
    })
    .join('');

  const bskyContent = bskyPosts
    .map((p) => {
      const s = SUBJECT_BY_SLUG[p.slug];
      const sc = Math.round(s.score);
      return `<div style="padding:14px 15px;border-bottom:1px solid #E8EDF2;${p.active ? 'background:#FAFAFB;' : ''}">
        <div style="display:flex;align-items:flex-start;gap:10px;">
          <img src="${AVATAR_URI(p.slug)}" style="width:34px;height:34px;border-radius:999px;object-fit:cover;border:1px solid rgba(0,0,0,0.08);flex-shrink:0;" alt=""/>
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;gap:4px;min-width:0;">
              <span style="font-size:13.5px;font-weight:600;color:#1C1C1C;white-space:nowrap;">${esc(s.name)}</span>
              ${
                p.active
                  ? `<span style="position:relative;display:inline-flex;align-items:center;">
                      <span class="ring-pill-expanded" style="height:20px;font-size:12px;padding:0 7px 0 4px;">${scoreRingSvg(sc, 13)}<span>${sc}</span></span>
                      <span style="position:absolute;left:24px;top:9px;z-index:40;">${CURSOR_SVG}</span>
                    </span>`
                  : `<span style="display:inline-flex;">${scoreRingSvg(sc, 14)}</span>`
              }
              <span style="font-size:12px;color:#6B7280;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">@${esc(p.handle)}</span>
            </div>
            <p style="margin:3px 0 0;font-size:13px;line-height:18.5px;color:#1C1C1C;">${esc(p.body)}</p>
            ${BSKY_ACTIONS(p.replies, p.reposts, p.likes)}
          </div>
        </div>
      </div>`;
    })
    .join('');

  const liContent = `<div style="padding:8px;display:flex;flex-direction:column;gap:8px;">
    ${liPosts
      .map((p) => {
        const s = SUBJECT_BY_SLUG[p.slug];
        const sc = Math.round(s.score);
        return `<div style="background:#FFFFFF;border:1px solid #E5E3DF;border-radius:10px;padding:12px 13px;">
          <div style="display:flex;align-items:flex-start;gap:9px;">
            <img src="${AVATAR_URI(p.slug)}" style="width:34px;height:34px;border-radius:999px;object-fit:cover;border:1px solid rgba(0,0,0,0.08);flex-shrink:0;" alt=""/>
            <div style="flex:1;min-width:0;">
              <div style="display:flex;align-items:center;gap:4px;">
                <span style="font-size:13.5px;font-weight:600;color:#1C1C1C;white-space:nowrap;">${esc(s.name)}</span>
                <span style="display:inline-flex;">${scoreRingSvg(sc, 14)}</span>
                <span style="font-size:11.5px;color:#6B6B6B;">• ${p.degree}</span>
              </div>
              <div style="font-size:11.5px;color:#6B6B6B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.headline)}</div>
              <div style="font-size:11px;color:#8A8A8A;margin-top:1px;">${esc(p.date)}</div>
            </div>
          </div>
          <p style="margin:7px 0 0;font-size:12.8px;line-height:18px;color:#1C1C1C;">${esc(p.body)}</p>
        </div>`;
      })
      .join('')}
  </div>`;

  return wrapDoc(`
    <div class="stage" style="display:flex;flex-direction:column;padding:42px 52px 0;">
      <div style="text-align:center;max-width:760px;margin:0 auto;">
        <h1 style="margin:0;font-size:34px;font-weight:500;line-height:1.15;letter-spacing:-0.028em;color:#1C1C1C;">
          Works across X, Bluesky, and LinkedIn
        </h1>
        <p style="margin:9px 0 0;font-size:15.5px;line-height:1.5;color:#525252;">
          Matches verified handles natively on profiles and timelines — never on mentions or reposts.
        </p>
      </div>

      <div style="margin-top:34px;flex:1;display:flex;gap:18px;min-height:0;">
        ${cardShell(X_ICON(12, '#1C1C1C'), 'x.com', xContent)}
        ${cardShell(
          BSKY_ICON(13, '#0085FF'),
          'bsky.app',
          bskyContent,
          '#FFFFFF',
          `<div style="position:absolute;top:222px;left:134px;z-index:20;">${hoverInspectorHtml('gary-marcus', { width: 214 })}</div>`,
        )}
        ${cardShell(LI_ICON(12, '#0A66C2'), 'linkedin.com', liContent, '#F4F2EE')}
      </div>
    </div>
  `);
}

function buildSlide4Html(ext) {
  const bskyPosts = [
    {
      slug: 'gary-marcus',
      handle: 'garymarcus.bsky.social',
      date: 'Aug 18, 2026',
      body: 'Breaking: Young adults are now more concerned about AI than enthusiastic. via @pewresearch.org',
      replies: '10',
      reposts: '24',
      likes: '73',
    },
    {
      slug: 'yann-lecun',
      handle: 'yann-lecun.bsky.social',
      date: 'Dec 2, 2024',
      body: "The total distance flown passengers on US airlines since the last crash is 2.3 light-years. That's about 2.2*10^13 km. The last crash was on Feb 12, 2009.",
      replies: '4',
      reposts: '8',
      likes: '161',
    },
    {
      slug: 'bill-gates',
      handle: 'billgates.bsky.social',
      date: 'Oct 29, 2025',
      body: 'Climate change is one of the most serious challenges we face, and I’m committed as ever to supporting breakthroughs that will help the world reach net-zero.',
      replies: '137',
      reposts: '38',
      likes: '278',
    },
    {
      slug: 'rodney-brooks',
      handle: 'rodneyabrooks.bsky.social',
      date: 'Jul 22, 2026',
      body: "Report from Tesla's earnings call today. The magical-thinking promises about Optimus have caused so many others to pile on to the humanoid in the sky dream.",
      replies: '0',
      reposts: '3',
      likes: '30',
    },
  ];

  const feedRows = bskyPosts
    .map((p) => {
      const s = SUBJECT_BY_SLUG[p.slug];
      const sc = Math.round(s.score);
      return `<div style="padding:26px 20px;border-bottom:1px solid #E8EDF2;">
        <div style="display:flex;align-items:flex-start;gap:11px;">
          <img src="${AVATAR_URI(p.slug)}" style="width:38px;height:38px;border-radius:999px;object-fit:cover;border:1px solid rgba(0,0,0,0.08);flex-shrink:0;" alt=""/>
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;gap:5px;">
              <span style="font-size:14.5px;font-weight:600;color:#1C1C1C;">${esc(s.name)}</span>
              ${scoreRingSvg(sc, 14)}
              <span style="font-size:13px;color:#6B7280;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">@${esc(p.handle)} · ${esc(p.date)}</span>
            </div>
            <p style="margin:4px 0 0;font-size:14px;line-height:20px;color:#1C1C1C;">${esc(p.body)}</p>
            ${BSKY_ACTIONS(p.replies, p.reposts, p.likes)}
          </div>
        </div>
      </div>`;
    })
    .join('');

  const featureRow = (iconPath, text) => `
    <div style="display:flex;align-items:center;gap:12px;font-size:14.5px;color:#27272A;">
      <span style="width:28px;height:28px;border-radius:8px;background:#FFFFFF;border:1px solid #E5E5E8;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;box-shadow:0 1px 2px rgba(0,0,0,0.03);">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none">${iconPath}</svg>
      </span>
      <span>${text}</span>
    </div>`;

  return wrapDoc(`
    <div class="stage" style="display:flex;">
      <!-- Left Editorial Column -->
      <div style="width:492px;padding:76px 40px 64px 68px;display:flex;flex-direction:column;justify-content:space-between;">
        <div>
          <div style="display:inline-flex;align-items:center;gap:8px;margin-bottom:34px;">
            ${logoMarkSvg(21, '#1C1C1C')}
            <span style="font-size:16.5px;font-weight:500;letter-spacing:-0.02em;color:#1C1C1C;">opencred</span>
          </div>

          <h1 style="margin:0;font-size:42px;font-weight:500;line-height:1.1;letter-spacing:-0.032em;color:#1C1C1C;">
            Search anyone.<br/>Toggle any site.
          </h1>

          <p style="margin:18px 0 0;font-size:16px;line-height:1.56;color:#525252;max-width:366px;">
            See every tracked person on the current tab, search the full index, or turn rings on and off per platform.
          </p>

          <div style="margin-top:32px;display:flex;flex-direction:column;gap:14px;">
            ${featureRow('<circle cx="8" cy="8" r="5" stroke="#1C1C1C" stroke-width="1.4"/><circle cx="8" cy="8" r="2" fill="#18794E"/>', 'Lists records detected on the active tab')}
            ${featureRow('<circle cx="7" cy="7" r="4.5" stroke="#1C1C1C" stroke-width="1.4"/><path d="M10.5 10.5L13.5 13.5" stroke="#1C1C1C" stroke-width="1.4" stroke-linecap="round"/>', 'Instant search across all public records')}
            ${featureRow('<rect x="2" y="5" width="12" height="6" rx="3" stroke="#1C1C1C" stroke-width="1.4"/><circle cx="11" cy="8" r="1.8" fill="#1C1C1C"/>', 'Per-site switches for X, LinkedIn &amp; Bluesky')}
          </div>
        </div>

        <div style="border-top:1px solid #E8E8EB;padding-top:18px;font-size:13px;color:#6B6B6B;">
          Click any person in the popup to open Deep View right on the page.
        </div>
      </div>

      <!-- Right Browser Window with REAL Extension Popup -->
      <div style="flex:1;padding:48px 56px 0 12px;display:flex;flex-direction:column;position:relative;">
        <div class="browser-frame" style="flex:1;position:relative;">
          ${browserTopBarHtml('bsky.app', { activeToolbar: true })}

          <!-- Bluesky tab bar -->
          <div style="display:flex;height:42px;border-bottom:1px solid #E8EDF2;flex-shrink:0;">
            <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;">
              <span style="padding-bottom:11px;font-size:13.5px;color:#737373;">Discover</span>
            </div>
            <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;">
              <span style="padding-bottom:8.5px;font-size:13.5px;font-weight:600;color:#1C1C1C;">Following</span>
              <span style="height:2.5px;width:64px;border-radius:2px;background:#0085FF;"></span>
            </div>
          </div>

          <div style="flex:1;overflow:hidden;opacity:0.52;">
            ${feedRows}
          </div>

          <!-- Real Extension Popup anchored cleanly under toolbar icon -->
          <div style="position:absolute;top:52px;right:18px;width:308px;border-radius:12px;overflow:hidden;border:1px solid rgba(0,0,0,0.12);box-shadow:0 2px 6px rgba(0,0,0,0.06), 0 24px 56px rgba(0,0,0,0.18), 0 8px 20px rgba(0,0,0,0.08);z-index:30;background:#FFFFFF;">
            <img src="${ext.popupUri}" style="width:100%;height:auto;display:block;" alt="" />
          </div>
        </div>
      </div>
    </div>
  `);
}

// ------------------------------------------------------------------ promotional tiles

function buildPromoSmallHtml() {
  return wrapDoc(`
    <div style="width:440px;height:280px;position:relative;overflow:hidden;background:#151C25;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:34px 28px 26px;text-align:center;">
      <!-- Signature dithered cumulus sky backdrop -->
      <img src="${SKY_WEBP_URI}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 38%;opacity:0.54;pointer-events:none;" alt=""/>
      <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(21,28,37,0.36) 0%, rgba(21,28,37,0.68) 58%, rgba(21,28,37,0.94) 100%);pointer-events:none;"></div>

      <div style="position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;margin-top:14px;">
        <div style="display:flex;align-items:center;gap:12px;">
          ${logoMarkSvg(38, '#FFFFFF')}
          <span style="font-size:42px;font-weight:500;letter-spacing:-0.032em;line-height:1;color:#FFFFFF;">opencred</span>
        </div>
        <p style="margin:16px 0 0;font-size:15.5px;line-height:22px;color:rgba(255,255,255,0.82);max-width:340px;">
          Public track records beside names on X, Bluesky, and LinkedIn
        </p>
      </div>

      <!-- Quiet score pill signature -->
      <div style="position:relative;z-index:2;display:flex;align-items:center;gap:8px;">
        <span style="display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 10px 0 7px;border-radius:999px;background:rgba(255,255,255,0.09);border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(6px);font-size:12.5px;font-weight:500;color:#FFFFFF;font-variant-numeric:tabular-nums;">
          ${scoreRingSvg(84, 13, { dark: true })}<span>84</span>
        </span>
        <span style="display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 10px 0 7px;border-radius:999px;background:rgba(255,255,255,0.09);border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(6px);font-size:12.5px;font-weight:500;color:#FFFFFF;font-variant-numeric:tabular-nums;">
          ${scoreRingSvg(73, 13, { dark: true })}<span>73</span>
        </span>
        <span style="display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 10px 0 7px;border-radius:999px;background:rgba(255,255,255,0.09);border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(6px);font-size:12.5px;font-weight:500;color:#FFFFFF;font-variant-numeric:tabular-nums;">
          ${scoreRingSvg(58, 13, { dark: true })}<span>58</span>
        </span>
      </div>
    </div>
  `);
}

function buildPromoMarqueeHtml() {
  const miniPosts = [
    {
      slug: 'warren-buffett',
      handle: 'WarrenBuffett',
      date: 'May 2, 2013',
      body: 'Warren is in the house.',
    },
    {
      slug: 'elon-musk',
      handle: 'elonmusk',
      date: 'Dec 31, 2024',
      body: '𝕏 is the number 1 source of news on Earth.',
      active: true,
    },
    {
      slug: 'dario-amodei',
      handle: 'DarioAmodei',
      date: 'Sep 23, 2026',
      body: 'As we’ve demonstrated today, humans can collaborate with AI to perform the experiments, validate key results in a few weeks and, if necessary, work with the AI to iterate on what they find.',
    },
    {
      slug: 'nassim-taleb',
      handle: 'nntaleb',
      date: 'Sep 19, 2025',
      body: 'scientists that come up with new ideas & frameworks are more often the experienced ones, not the young as we tend to believe.',
    },
    {
      slug: 'sam-altman',
      handle: 'sama',
      date: 'Dec 4, 2024',
      body: 'each weekday, we will have a livestream with a launch or demo, some big ones and some stocking stuffers.',
    },
  ];

  const rows = miniPosts
    .map((p) => {
      const s = SUBJECT_BY_SLUG[p.slug];
      const sc = Math.round(s.score);
      return `<div style="padding:16px 20px;border-bottom:1px solid #EFEFEF;${p.active ? 'background:#FAFAFB;' : ''}">
        <div style="display:flex;align-items:flex-start;gap:11px;">
          <img src="${AVATAR_URI(p.slug)}" style="width:36px;height:36px;border-radius:999px;object-fit:cover;border:1px solid rgba(0,0,0,0.08);flex-shrink:0;" alt=""/>
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;gap:3px;">
              <span style="font-size:14px;font-weight:600;color:#1C1C1C;">${esc(s.name)}</span>
              ${X_VERIFIED(15)}
              ${
                p.active
                  ? `<span style="margin:0 3px;position:relative;display:inline-flex;align-items:center;">
                      <span class="ring-pill-expanded">${scoreRingSvg(sc, 14)}<span>${sc}</span></span>
                      <span style="position:absolute;left:26px;top:11px;z-index:40;">${CURSOR_SVG}</span>
                    </span>`
                  : `<span style="margin:0 3px;display:inline-flex;">${scoreRingSvg(sc, 14)}</span>`
              }
              <span style="font-size:13px;color:#737373;">@${esc(p.handle)} · ${esc(p.date)}</span>
            </div>
            <p style="margin:4px 0 0;font-size:14px;line-height:20px;color:#1C1C1C;">${esc(p.body)}</p>
          </div>
        </div>
      </div>`;
    })
    .join('');

  return wrapDoc(`
    <div style="width:1400px;height:560px;position:relative;overflow:hidden;background:#151C25;display:flex;align-items:stretch;">
      <!-- Signature dithered cumulus sky backdrop -->
      <img src="${SKY_WEBP_URI}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 32%;opacity:0.56;pointer-events:none;" alt=""/>
      <div style="position:absolute;inset:0;background:linear-gradient(90deg, rgba(21,28,37,0.88) 0%, rgba(21,28,37,0.72) 48%, rgba(21,28,37,0.34) 100%);pointer-events:none;"></div>
      <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(21,28,37,0.22) 0%, rgba(21,28,37,0.06) 45%, rgba(21,28,37,0.8) 100%);pointer-events:none;"></div>

      <!-- Left editorial copy -->
      <div style="position:relative;z-index:2;width:650px;padding:74px 48px 64px 82px;display:flex;flex-direction:column;justify-content:space-between;">
        <div>
          <div style="display:inline-flex;align-items:center;gap:10px;margin-bottom:32px;">
            ${logoMarkSvg(26, '#FFFFFF')}
            <span style="font-size:21px;font-weight:500;letter-spacing:-0.025em;color:#FFFFFF;">opencred</span>
          </div>

          <h1 style="margin:0;font-size:52px;font-weight:500;line-height:1.08;letter-spacing:-0.032em;color:#FFFFFF;">
            Check anyone<br/>while you scroll
          </h1>

          <p style="margin:20px 0 0;font-size:19px;line-height:1.5;color:rgba(255,255,255,0.8);max-width:470px;">
            Public track records beside names on X, Bluesky, and LinkedIn — with verbatim quotes and primary sources.
          </p>
        </div>

        <div style="display:flex;align-items:center;gap:10px;">
          <span style="display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 14px;border-radius:999px;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.18);font-size:13.5px;font-weight:500;color:#FFFFFF;">
            ${X_ICON(12, '#FFFFFF')}<span>X</span>
          </span>
          <span style="display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 14px;border-radius:999px;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.18);font-size:13.5px;font-weight:500;color:#FFFFFF;">
            ${BSKY_ICON(13, '#FFFFFF')}<span>Bluesky</span>
          </span>
          <span style="display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 14px;border-radius:999px;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.18);font-size:13.5px;font-weight:500;color:#FFFFFF;">
            ${LI_ICON(12, '#FFFFFF')}<span>LinkedIn</span>
          </span>
          <span style="margin-left:6px;font-size:13.5px;color:rgba(255,255,255,0.62);">Free &amp; open source</span>
        </div>
      </div>

      <!-- Right elevated product card -->
      <div style="position:relative;z-index:2;flex:1;padding:56px 76px 0 18px;display:flex;flex-direction:column;">
        <div style="flex:1;background:#FFFFFF;border-radius:16px 16px 0 0;border:1px solid rgba(255,255,255,0.22);box-shadow:0 28px 72px rgba(0,0,0,0.48), 0 8px 24px rgba(0,0,0,0.28);overflow:hidden;display:flex;flex-direction:column;position:relative;">
          ${browserTopBarHtml('x.com/home')}
          <div style="flex:1;overflow:hidden;">
            ${rows}
          </div>
          <!-- Floating hover inspector card anchored right below Elon's post line so quote stays 100% readable -->
          <div style="position:absolute;top:186px;left:161px;z-index:20;">
            ${hoverInspectorHtml('elon-musk', { width: 224 })}
          </div>
        </div>
      </div>
    </div>
  `);
}

// ------------------------------------------------------------------ render pipeline

function writeRgb24Png(rawPath, outPath, width, height) {
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-i',
      rawPath,
      '-vf',
      `scale=${width}:${height}:flags=lanczos`,
      '-pix_fmt',
      'rgb24',
      outPath,
    ],
    { stdio: 'inherit' },
  );
}

async function main() {
  console.log('1/2 Capturing real extension Deep View & Popup at 2x Retina...');
  const ext = await captureRealExtensionComponents();

  console.log('2/2 Rendering 4 screenshots + 2 promo tiles at 2x Retina...');
  const browser = await chromium.launch({ channel: 'chromium', headless: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opencred-store-png-'));
  fs.mkdirSync(STORE_DIR, { recursive: true });

  const jobs = [
    { name: '1-hero-timeline-1280x800.png', width: 1280, height: 800, html: buildSlide1Html() },
    { name: '2-deep-view-receipts-1280x800.png', width: 1280, height: 800, html: buildSlide2Html(ext) },
    { name: '3-every-platform-1280x800.png', width: 1280, height: 800, html: buildSlide3Html() },
    { name: '4-toolbar-popup-1280x800.png', width: 1280, height: 800, html: buildSlide4Html(ext) },
    { name: 'promo-small-440x280.png', width: 440, height: 280, html: buildPromoSmallHtml() },
    { name: 'promo-marquee-1400x560.png', width: 1400, height: 560, html: buildPromoMarqueeHtml() },
  ];

  try {
    for (const job of jobs) {
      const ctx = await browser.newContext({
        viewport: { width: job.width, height: job.height },
        deviceScaleFactor: 2,
      });
      const page = await ctx.newPage();
      await page.setContent(job.html, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await sleep(150);
      const rawPath = path.join(tmpDir, job.name);
      await page.screenshot({ path: rawPath, type: 'png' });
      const outPath = path.join(STORE_DIR, job.name);
      writeRgb24Png(rawPath, outPath, job.width, job.height);
      await ctx.close();
      console.log(`  ✓ ${job.name} (${job.width}x${job.height} RGB24)`);
    }
  } finally {
    await browser.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
