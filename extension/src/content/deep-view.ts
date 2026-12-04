import {
  claimSidebarLabel,
  detectSourceKind,
  extractHostLabel,
  extractYear,
  formatClaimTypeLabel,
  formatDateHuman,
  formatDateMonthYear,
  formatIntegerScore,
  initialsForName,
  isSafeHttpUrl,
  judgesLabel,
  parseRationaleBullets,
  resolveAssetUrl,
  summarizeCriteria,
} from '../lib/format';
import {
  createStageMarkSvg,
  orderedSubScores,
  outcomeMeta,
  scoreDisplay,
  scoreTextColor,
  type SurfaceTheme,
} from '../lib/score';
import { fetchSubjectDetail, getCachedSubjectDetail } from '../lib/storage';
import type { Claim, SubScoreKey, Subject } from '../lib/types';

const SVG_NS = 'http://www.w3.org/2000/svg';

function createSvgElement(
  viewBox: string,
  width: number,
  height: number,
  paths: Array<{
    tag?: 'path' | 'circle' | 'rect' | 'line' | 'polyline';
    attrs: Record<string, string>;
  }>,
  className?: string,
): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);
  svg.style.display = 'block';
  svg.style.flexShrink = '0';

  for (const item of paths) {
    const el = document.createElementNS(SVG_NS, item.tag ?? 'path');
    for (const [k, v] of Object.entries(item.attrs)) {
      el.setAttribute(k, v);
    }
    svg.appendChild(el);
  }
  return svg;
}

function createSearchSvg(size = 14): SVGSVGElement {
  return createSvgElement('0 0 16 16', size, size, [
    { tag: 'circle', attrs: { cx: '7', cy: '7', r: '4.75', stroke: 'currentColor', 'stroke-width': '1.5' } },
    { attrs: { d: 'M10.75 10.75L14 14', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round' } },
  ]);
}

function createExternalSvg(size = 14): SVGSVGElement {
  return createSvgElement('0 0 16 16', size, size, [
    {
      attrs: {
        d: 'M12.5 8.75V12a1.25 1.25 0 0 1-1.25 1.25H4A1.25 1.25 0 0 1 2.75 12V4.75A1.25 1.25 0 0 1 4 3.5h3.25',
        stroke: 'currentColor',
        'stroke-width': '1.4',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
    },
    {
      attrs: {
        d: 'M9.5 2.75h3.75V6.5M8 8l5.25-5.25',
        stroke: 'currentColor',
        'stroke-width': '1.4',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
    },
  ]);
}

function createCloseSvg(size = 14): SVGSVGElement {
  return createSvgElement('0 0 16 16', size, size, [
    {
      attrs: {
        d: 'M4 4l8 8M12 4l-8 8',
        stroke: 'currentColor',
        'stroke-width': '1.5',
        'stroke-linecap': 'round',
      },
    },
  ]);
}

function createDocSvg(size = 14): SVGSVGElement {
  return createSvgElement('0 0 16 16', size, size, [
    {
      attrs: {
        d: 'M4.5 2.5h4.75L12.5 5.75V13a.75.75 0 0 1-.75.75h-7.25A.75.75 0 0 1 3.75 13V3.25A.75.75 0 0 1 4.5 2.5Z',
        stroke: 'currentColor',
        'stroke-width': '1.3',
        'stroke-linejoin': 'round',
      },
    },
    {
      attrs: {
        d: 'M9 2.75V6h3.25M6 8.5h4M6 11h2.75',
        stroke: 'currentColor',
        'stroke-width': '1.25',
        'stroke-linecap': 'round',
      },
    },
  ]);
}

function createChartSvg(size = 14): SVGSVGElement {
  return createSvgElement('0 0 16 16', size, size, [
    {
      attrs: {
        d: 'M3.5 12.5h9M5.25 12.5V8.5M8 12.5V4.5M10.75 12.5V6.75',
        stroke: 'currentColor',
        'stroke-width': '1.4',
        'stroke-linecap': 'round',
      },
    },
  ]);
}

function createXLogoSvg(size = 13): SVGSVGElement {
  return createSvgElement('0 0 24 24', size, size, [
    {
      attrs: {
        d: 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z',
        fill: 'currentColor',
      },
    },
  ]);
}

function createCheckSvg(size = 12): SVGSVGElement {
  return createSvgElement('0 0 12 12', size, size, [
    {
      attrs: {
        d: 'M2.5 6.25L4.85 8.6L9.5 3.6',
        stroke: 'currentColor',
        'stroke-width': '1.5',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
    },
  ]);
}

function createChevronRightSvg(size = 12): SVGSVGElement {
  return createSvgElement('0 0 12 12', size, size, [
    {
      attrs: {
        d: 'M4.5 2.5L8 6L4.5 9.5',
        stroke: 'currentColor',
        'stroke-width': '1.45',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
    },
  ], 'oc-chevron');
}

function createArrowUpRightSvg(size = 11): SVGSVGElement {
  return createSvgElement('0 0 12 12', size, size, [
    {
      attrs: {
        d: 'M3.5 8.5L8.5 3.5M4.5 3.5H8.5V7.5',
        stroke: 'currentColor',
        'stroke-width': '1.35',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
    },
  ]);
}

function createPlaySvg(size = 13): SVGSVGElement {
  return createSvgElement('0 0 16 16', size, size, [
    {
      attrs: {
        d: 'M5.25 3.6L12.4 8L5.25 12.4V3.6Z',
        fill: 'currentColor',
      },
    },
  ]);
}

function createMicSvg(size = 13): SVGSVGElement {
  return createSvgElement('0 0 16 16', size, size, [
    {
      attrs: {
        d: 'M8 2.25A2.25 2.25 0 0 0 5.75 4.5V8A2.25 2.25 0 0 0 10.25 8V4.5A2.25 2.25 0 0 0 8 2.25Z',
        stroke: 'currentColor',
        'stroke-width': '1.35',
      },
    },
    {
      attrs: {
        d: 'M3.75 7.75A4.25 4.25 0 0 0 12.25 7.75M8 12V14',
        stroke: 'currentColor',
        'stroke-width': '1.35',
        'stroke-linecap': 'round',
      },
    },
  ]);
}

const DEEP_VIEW_STYLES = `
:host {
  all: initial;
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  pointer-events: none;
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, "Helvetica Neue", Arial, sans-serif;
  font-feature-settings: "cv02", "cv03", "cv04", "cv11";
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

*, *::before, *::after {
  box-sizing: border-box;
}

.oc-backdrop {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
  pointer-events: auto;
  opacity: 0;
  backdrop-filter: blur(0px);
  -webkit-backdrop-filter: blur(0px);
  will-change: opacity;
  transition:
    opacity 155ms cubic-bezier(0.32, 0.72, 0, 1),
    backdrop-filter 155ms cubic-bezier(0.32, 0.72, 0, 1),
    -webkit-backdrop-filter 155ms cubic-bezier(0.32, 0.72, 0, 1);
  background: var(--oc-backdrop);
}

.oc-backdrop[data-open="true"] {
  opacity: 1;
  backdrop-filter: blur(2.5px);
  -webkit-backdrop-filter: blur(2.5px);
  transition:
    opacity 200ms cubic-bezier(0.16, 1, 0.3, 1),
    backdrop-filter 220ms cubic-bezier(0.16, 1, 0.3, 1),
    -webkit-backdrop-filter 220ms cubic-bezier(0.16, 1, 0.3, 1);
}

.oc-backdrop[data-theme="light"] {
  --oc-backdrop: rgba(20, 20, 22, 0.28);
  --oc-win-bg: #FFFFFF;
  --oc-win-border: rgba(0, 0, 0, 0.08);
  --oc-win-shadow: 0 24px 64px rgba(0, 0, 0, 0.16), 0 4px 16px rgba(0, 0, 0, 0.06);
  --oc-sidebar-bg: #F4F4F5;
  --oc-canvas-bg: #FFFFFF;
  --oc-card-bg: #FFFFFF;
  --oc-card-band: #F4F4F5;
  --oc-tray-bg: #F4F4F5;
  --oc-hover-bg: rgba(0, 0, 0, 0.045);
  --oc-active-card-bg: #FFFFFF;
  --oc-active-card-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
  --oc-border: #E6E6E8;
  --oc-hairline: #EFEFEF;
  --oc-ink-1: #1C1C1C;
  --oc-ink-2: #4A4A4A;
  --oc-ink-3: #6B6B6B;
  --oc-ink-4: #8A8A8A;
  --oc-chip-bg: #EFEFEF;
  --oc-chip-ink: #6B6B6B;
  --oc-avatar-ring: rgba(0, 0, 0, 0.08);
  --oc-avatar-bg: #E5E5E7;
  --oc-focus: rgba(28, 28, 28, 0.28);
  --oc-check-green: #16A34A;
  --oc-flash-ring: rgba(28, 28, 28, 0.18);
  --oc-scroll-thumb: rgba(0, 0, 0, 0.14);
  --oc-src-bg: #FAFAFB;
  --oc-src-foot-bg: #F3F3F5;
  --oc-src-tile-bg: #FFFFFF;
  --oc-quote-rule: #D4D4D8;
  --oc-verdict-good-bg: rgba(22, 163, 74, 0.10);
  --oc-verdict-bad-bg: rgba(217, 119, 6, 0.11);
  --oc-verdict-neutral-bg: rgba(28, 28, 28, 0.06);
}

.oc-backdrop[data-theme="dark"] {
  --oc-backdrop: rgba(0, 0, 0, 0.62);
  --oc-win-bg: #111113;
  --oc-win-border: rgba(255, 255, 255, 0.09);
  --oc-win-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.07), 0 28px 72px rgba(0, 0, 0, 0.78);
  --oc-sidebar-bg: #161618;
  --oc-canvas-bg: #111113;
  --oc-card-bg: #1C1C20;
  --oc-card-band: #18181C;
  --oc-tray-bg: #18181C;
  --oc-hover-bg: rgba(255, 255, 255, 0.055);
  --oc-active-card-bg: #232328;
  --oc-active-card-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
  --oc-border: rgba(255, 255, 255, 0.09);
  --oc-hairline: rgba(255, 255, 255, 0.075);
  --oc-ink-1: #F2F2F2;
  --oc-ink-2: #B8B8BE;
  --oc-ink-3: #8A8A93;
  --oc-ink-4: #7A7A82;
  --oc-chip-bg: rgba(255, 255, 255, 0.08);
  --oc-chip-ink: #A0A0A8;
  --oc-avatar-ring: rgba(255, 255, 255, 0.12);
  --oc-avatar-bg: #25252A;
  --oc-focus: rgba(255, 255, 255, 0.30);
  --oc-check-green: #34D399;
  --oc-flash-ring: rgba(255, 255, 255, 0.25);
  --oc-scroll-thumb: rgba(255, 255, 255, 0.16);
  --oc-src-bg: #18181B;
  --oc-src-foot-bg: #141417;
  --oc-src-tile-bg: #232328;
  --oc-quote-rule: rgba(255, 255, 255, 0.18);
  --oc-verdict-good-bg: rgba(52, 211, 153, 0.12);
  --oc-verdict-bad-bg: rgba(245, 158, 11, 0.13);
  --oc-verdict-neutral-bg: rgba(255, 255, 255, 0.08);
}

.oc-window {
  width: min(980px, calc(100vw - 32px));
  height: min(700px, calc(100vh - 48px));
  background: var(--oc-win-bg);
  border: 1px solid var(--oc-win-border);
  border-radius: 16px;
  box-shadow: var(--oc-win-shadow);
  display: flex;
  flex-direction: row;
  overflow: hidden;
  color: var(--oc-ink-1);
  opacity: 0;
  transform: translate3d(0, 10px, 0) scale(0.972);
  will-change: transform, opacity;
  transition:
    transform 155ms cubic-bezier(0.32, 0.72, 0, 1),
    opacity 135ms cubic-bezier(0.32, 0.72, 0, 1);
}

.oc-window:focus {
  outline: none;
}

.oc-backdrop[data-open="true"] .oc-window {
  opacity: 1;
  transform: translate3d(0, 0, 0) scale(1);
  transition:
    transform 230ms cubic-bezier(0.16, 1, 0.3, 1),
    opacity 170ms cubic-bezier(0.16, 1, 0.3, 1);
}

@media (prefers-reduced-motion: reduce) {
  .oc-backdrop,
  .oc-backdrop[data-open="true"],
  .oc-window,
  .oc-backdrop[data-open="true"] .oc-window {
    transition: none;
    transform: none;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
}

/* Left full-height sidebar */
.oc-sidebar {
  width: 276px;
  flex-shrink: 0;
  background: var(--oc-sidebar-bg);
  border-right: 1px solid var(--oc-border);
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.oc-sb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 14px 16px 12px;
  flex-shrink: 0;
}

.oc-sb-person {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.oc-avatar {
  width: 24px;
  height: 24px;
  border-radius: 999px;
  overflow: hidden;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--oc-avatar-bg);
  border: 1px solid var(--oc-avatar-ring);
  font-size: 10px;
  font-weight: 600;
  color: var(--oc-ink-2);
}

.oc-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.oc-avatar--sm {
  width: 22px;
  height: 22px;
  font-size: 9.5px;
}

.oc-avatar--md {
  width: 32px;
  height: 32px;
  font-size: 11px;
}

.oc-sb-name {
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: -0.015em;
  color: var(--oc-ink-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.oc-sb-score {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  font-size: 13px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--oc-ink-1);
}

.oc-sb-score--words {
  font-size: 12px;
  font-weight: 500;
  color: var(--oc-ink-2);
  white-space: nowrap;
}

.oc-icon-btn {
  all: unset;
  box-sizing: border-box;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--oc-ink-3);
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 110ms ease, color 110ms ease;
}

.oc-icon-btn:hover {
  background: var(--oc-hover-bg);
  color: var(--oc-ink-1);
}

.oc-icon-btn:focus-visible {
  box-shadow: 0 0 0 2px var(--oc-focus);
}

.oc-icon-btn[aria-pressed="true"] {
  background: var(--oc-hover-bg);
  color: var(--oc-ink-1);
}

.oc-sb-search-wrap {
  padding: 0 12px 10px;
  flex-shrink: 0;
}

.oc-sb-search-box {
  position: relative;
  display: flex;
  align-items: center;
  background: var(--oc-card-bg);
  border: 1px solid var(--oc-border);
  border-radius: 8px;
}

.oc-sb-search-input {
  width: 100%;
  height: 30px;
  padding: 0 26px 0 10px;
  border: none;
  background: transparent;
  color: var(--oc-ink-1);
  font-family: inherit;
  font-size: 12px;
  outline: none;
}

.oc-sb-search-input::placeholder {
  color: var(--oc-ink-4);
}

.oc-sb-search-clear {
  all: unset;
  box-sizing: border-box;
  position: absolute;
  right: 6px;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--oc-ink-4);
  cursor: pointer;
}

.oc-sb-search-clear:hover {
  color: var(--oc-ink-1);
  background: var(--oc-hover-bg);
}

/* Category score-filter card (no "All" row; none selected = all) */
.oc-cat-wrap {
  padding: 0 12px 12px;
  flex-shrink: 0;
}

.oc-cat-card {
  background: var(--oc-card-bg);
  border: 1px solid var(--oc-border);
  border-radius: 10px;
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.oc-cat-row {
  all: unset;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 7px;
  cursor: pointer;
  transition: background-color 100ms ease;
}

.oc-cat-row:hover {
  background: var(--oc-hover-bg);
}

.oc-cat-row:focus-visible {
  box-shadow: inset 0 0 0 2px var(--oc-focus);
}

.oc-cat-row[aria-pressed="true"] {
  background: var(--oc-hover-bg);
}

.oc-cat-left {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.oc-cat-label {
  font-size: 12.5px;
  font-weight: 450;
  color: var(--oc-ink-1);
}

.oc-cat-row[aria-pressed="true"] .oc-cat-label {
  font-weight: 600;
}

.oc-cat-count {
  font-size: 11.5px;
  color: var(--oc-ink-4);
  font-variant-numeric: tabular-nums;
}

.oc-cat-right {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.oc-cat-score {
  font-size: 12.5px;
  font-weight: 550;
  font-variant-numeric: tabular-nums;
  min-width: 18px;
  text-align: right;
}

/* Claim list */
.oc-claim-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 2px 12px 12px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.oc-claim-list::-webkit-scrollbar,
.oc-canvas-body::-webkit-scrollbar {
  width: 6px;
}

.oc-claim-list::-webkit-scrollbar-thumb,
.oc-canvas-body::-webkit-scrollbar-thumb {
  background: var(--oc-scroll-thumb);
  border-radius: 999px;
}

.oc-claim-item {
  all: unset;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid transparent;
  cursor: pointer;
  transition: background-color 100ms ease, border-color 100ms ease;
}

.oc-claim-item:hover {
  background: var(--oc-hover-bg);
}

.oc-claim-item:focus-visible {
  box-shadow: inset 0 0 0 2px var(--oc-focus);
}

.oc-claim-item[aria-selected="true"] {
  background: var(--oc-active-card-bg);
  border-color: var(--oc-border);
  box-shadow: var(--oc-active-card-shadow);
}

.oc-claim-item-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.oc-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  flex-shrink: 0;
}

.oc-claim-title {
  font-size: 12.5px;
  font-weight: 400;
  color: var(--oc-ink-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.3;
}

.oc-claim-item[aria-selected="true"] .oc-claim-title {
  font-weight: 500;
  color: var(--oc-ink-1);
}

.oc-claim-year {
  font-size: 11px;
  color: var(--oc-ink-4);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.oc-sb-empty {
  padding: 20px 10px;
  text-align: center;
  font-size: 12px;
  color: var(--oc-ink-4);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.oc-text-btn {
  all: unset;
  box-sizing: border-box;
  font-size: 12px;
  font-weight: 500;
  color: var(--oc-ink-2);
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid var(--oc-border);
  background: var(--oc-card-bg);
}

.oc-text-btn:hover {
  color: var(--oc-ink-1);
  background: var(--oc-hover-bg);
}

.oc-sb-foot {
  border-top: 1px solid var(--oc-border);
  padding: 10px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  color: var(--oc-ink-4);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

/* Right reading canvas */
.oc-canvas {
  flex: 1;
  min-width: 0;
  min-height: 0;
  background: var(--oc-canvas-bg);
  display: flex;
  flex-direction: column;
}

.oc-canvas-top {
  height: 44px;
  flex-shrink: 0;
  border-bottom: 1px solid var(--oc-hairline);
  padding: 0 18px 0 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.oc-breadcrumb {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  color: var(--oc-ink-4);
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.oc-breadcrumb-sep {
  opacity: 0.5;
}

.oc-breadcrumb-current {
  color: var(--oc-ink-1);
  font-weight: 500;
}

.oc-canvas-controls {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.oc-canvas-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 24px 44px 28px;
}

.oc-canvas-inner {
  max-width: 608px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.oc-status-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  border-radius: 8px;
  background: var(--oc-tray-bg);
  border: 1px solid var(--oc-border);
  font-size: 12px;
  color: var(--oc-ink-3);
}

.oc-sb-sample-note {
  margin-top: 8px;
  padding: 10px 10px 4px;
  border-top: 1px solid var(--oc-hairline);
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11.5px;
  line-height: 1.4;
  color: var(--oc-ink-4);
}

.oc-sb-sample-link {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-weight: 500;
  color: var(--oc-ink-2);
  text-decoration: none;
  width: fit-content;
}

.oc-sb-sample-link:hover,
.oc-sb-sample-link:focus-visible {
  color: var(--oc-ink-1);
  text-decoration: underline;
  outline: none;
}

/* Embedded original source card */
.oc-source-card {
  background: var(--oc-src-bg);
  border: 1px solid var(--oc-border);
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.025);
}

.oc-source-main {
  padding: 16px 18px 15px;
}

.oc-source-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.oc-source-author {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.oc-source-author--social {
  align-items: center;
}

.oc-source-tile {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--oc-src-tile-bg);
  border: 1px solid var(--oc-border);
  color: var(--oc-ink-3);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 1px;
}

.oc-source-lines {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.oc-source-name {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.01em;
  color: var(--oc-ink-1);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.oc-source-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12px;
  line-height: 1.3;
  color: var(--oc-ink-4);
  font-variant-numeric: tabular-nums;
}

.oc-source-sub-dot {
  opacity: 0.55;
}

.oc-source-ext {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  color: var(--oc-ink-4);
  text-decoration: none;
  flex-shrink: 0;
  transition: background-color 110ms ease, color 110ms ease;
}

.oc-source-ext:hover,
.oc-source-ext:focus-visible {
  background: var(--oc-hover-bg);
  color: var(--oc-ink-1);
  outline: none;
}

.oc-source-quote {
  margin: 13px 0 0;
  font-size: 15.5px;
  font-weight: 450;
  line-height: 1.5;
  letter-spacing: -0.014em;
  color: var(--oc-ink-1);
  user-select: text;
}

.oc-source-quote--excerpt {
  font-size: 15px;
  line-height: 1.52;
  padding-left: 13px;
  border-left: 2px solid var(--oc-quote-rule);
}

.oc-source-foot {
  padding: 10px 18px;
  background: var(--oc-src-foot-bg);
  border-top: 1px solid var(--oc-hairline);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 12px;
}

.oc-source-foot-left {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.oc-verdict-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px 3px 7px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 550;
  line-height: 1.25;
}

.oc-verdict-pill[data-tone="good"] {
  background: var(--oc-verdict-good-bg);
}

.oc-verdict-pill[data-tone="bad"] {
  background: var(--oc-verdict-bad-bg);
}

.oc-verdict-pill[data-tone="neutral"] {
  background: var(--oc-verdict-neutral-bg);
}

.oc-verified-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--oc-ink-3);
}

.oc-verified-check {
  color: var(--oc-check-green);
}

.oc-judges-tag {
  color: var(--oc-ink-4);
}

/* Section headings */
.oc-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.oc-sec-title {
  font-size: 12px;
  font-weight: 500;
  color: var(--oc-ink-4);
}

.oc-sec-meta {
  font-size: 11.5px;
  color: var(--oc-ink-4);
  font-variant-numeric: tabular-nums;
}

/* What happened bullets with numbered citation chips */
.oc-bullets {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.oc-bullet {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
  line-height: 1.5;
  color: var(--oc-ink-2);
  user-select: text;
}

.oc-bullet-main {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.oc-bullet-dot {
  width: 4px;
  height: 4px;
  border-radius: 999px;
  background: var(--oc-ink-4);
  margin-top: 8px;
  flex-shrink: 0;
}

.oc-cite-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  margin-top: 2px;
}

.oc-cite-chip {
  all: unset;
  box-sizing: border-box;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  border-radius: 4px;
  background: var(--oc-chip-bg);
  color: var(--oc-chip-ink);
  font-size: 10.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 100ms ease, color 100ms ease;
}

.oc-cite-chip:hover {
  color: var(--oc-ink-1);
}

/* Collapsible resolution criteria row */
.oc-criteria {
  border-top: 1px solid var(--oc-hairline);
  border-bottom: 1px solid var(--oc-hairline);
  padding: 10px 0;
}

.oc-criteria-btn {
  all: unset;
  box-sizing: border-box;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 4px;
  cursor: pointer;
}

.oc-criteria-btn:focus-visible {
  outline: 2px solid var(--oc-focus);
  outline-offset: 4px;
  border-radius: 4px;
}

.oc-criteria-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.oc-criteria-left {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--oc-ink-1);
}

.oc-chevron {
  color: var(--oc-ink-4);
  transition: transform 140ms cubic-bezier(0.16, 1, 0.3, 1);
}

.oc-criteria[data-expanded="true"] .oc-chevron {
  transform: rotate(90deg);
}

.oc-criteria-date {
  font-size: 11.5px;
  color: var(--oc-ink-4);
}

.oc-criteria-text {
  padding-left: 18px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--oc-ink-3);
  user-select: text;
}

/* Evidence cards (Lightbound visual cards) */
.oc-evidence-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.oc-evidence-card {
  display: flex;
  flex-direction: column;
  background: var(--oc-card-bg);
  border: 1px solid var(--oc-border);
  border-radius: 10px;
  overflow: hidden;
  text-decoration: none;
  color: inherit;
  transition: border-color 120ms ease, box-shadow 180ms ease;
}

.oc-evidence-card:hover,
.oc-evidence-card:focus-visible {
  border-color: var(--oc-ink-4);
  outline: none;
}

.oc-evidence-card[data-flash="true"] {
  box-shadow: 0 0 0 2px var(--oc-flash-ring);
}

.oc-evidence-band {
  height: 32px;
  background: var(--oc-card-band);
  border-bottom: 1px solid var(--oc-hairline);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--oc-ink-4);
}

.oc-evidence-body {
  padding: 10px 12px;
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.oc-evidence-num {
  min-width: 17px;
  height: 17px;
  border-radius: 4px;
  background: var(--oc-chip-bg);
  color: var(--oc-chip-ink);
  font-size: 10.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: 1px;
  flex-shrink: 0;
}

.oc-evidence-meta-wrap {
  min-width: 0;
  flex: 1;
}

.oc-evidence-title {
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.35;
  color: var(--oc-ink-1);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.oc-evidence-sub {
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--oc-ink-4);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Agent checks / provenance tray */
.oc-tray {
  background: var(--oc-tray-bg);
  border: 1px solid var(--oc-border);
  border-radius: 12px;
  padding: 3px;
}

.oc-tray-card {
  background: var(--oc-card-bg);
  border-radius: 9px;
  border: 1px solid var(--oc-hairline);
  overflow: hidden;
}

.oc-tray-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 12px;
  font-size: 12px;
  color: var(--oc-ink-2);
  border-bottom: 1px solid var(--oc-hairline);
}

.oc-tray-row:last-child {
  border-bottom: none;
}

.oc-tray-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  font-size: 12px;
}

.oc-tray-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--oc-ink-2);
  text-decoration: none;
  font-weight: 500;
}

.oc-tray-link:hover,
.oc-tray-link:focus-visible {
  color: var(--oc-ink-1);
  outline: none;
}

.oc-tray-muted {
  color: var(--oc-ink-4);
  font-size: 11.5px;
}

@media (max-width: 760px) {
  .oc-window {
    flex-direction: column;
    height: min(760px, calc(100vh - 24px));
  }
  .oc-sidebar {
    width: 100%;
    max-height: 44%;
    border-right: none;
    border-bottom: 1px solid var(--oc-border);
  }
  .oc-canvas-body {
    padding: 18px 20px 24px;
  }
  .oc-evidence-grid {
    grid-template-columns: 1fr;
  }
}
`;

export interface DeepViewOpenOptions {
  subject: Subject;
  surface: SurfaceTheme;
  initialCategory?: SubScoreKey | null;
  restoreFocusTo?: HTMLElement | null;
}

const FOCUSABLE_SELECTOR = 'button, a[href], input, [tabindex]:not([tabindex="-1"])';
const FOCUS_PULL_LIMIT = 5;
const FOCUS_PULL_WINDOW_MS = 1000;

/** Gives every claim an id to select and focus it by, for records that carry none. */
function withClaimIds(subject: Subject): Subject {
  const claims = subject.claims;
  if (!claims || claims.every((claim) => typeof claim.id === 'string' && claim.id.length > 0)) {
    return subject;
  }
  return {
    ...subject,
    claims: claims.map((claim, i) =>
      typeof claim.id === 'string' && claim.id.length > 0 ? claim : { ...claim, id: `claim-${i + 1}` },
    ),
  };
}

export class DeepViewController {
  private host: HTMLDivElement | null = null;
  private shadow: ShadowRoot | null = null;
  private backdrop: HTMLDivElement | null = null;
  private windowEl: HTMLDivElement | null = null;

  private isOpen = false;
  private surface: SurfaceTheme = 'light';
  private subject: Subject | null = null;
  private selectedCategory: SubScoreKey | null = null;
  private selectedClaimId: string | null = null;
  private searchOpen = false;
  private searchQuery = '';
  private criteriaExpanded = false;
  private loadingDetail = false;
  private offlineError = false;
  private restoreFocusTo: HTMLElement | null = null;
  private prevBodyOverflow: string | null = null;
  private prevBodyPaddingRight: string | null = null;
  private prevHtmlOverflow: string | null = null;
  private closeTimer: number | null = null;
  private openRequestSeq = 0;
  private focusPulls: number[] = [];

  public isOwnNode(node: Node | null): boolean {
    if (!node || !this.host) return false;
    return node === this.host || this.host.contains(node);
  }

  public isModalOpen(): boolean {
    return this.isOpen;
  }

  public setSurface(surface: SurfaceTheme): void {
    this.surface = surface;
    if (this.backdrop) {
      this.backdrop.setAttribute('data-theme', surface);
    }
    if (this.isOpen) {
      this.render();
    }
  }

  private ensureMounted(): void {
    if (this.host && this.host.isConnected && this.backdrop && this.windowEl) {
      return;
    }
    if (this.host) {
      this.host.remove();
    }

    const host = document.createElement('div');
    host.setAttribute('data-opencred-deep-view', '1');
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = DEEP_VIEW_STYLES;
    shadow.appendChild(style);

    const backdrop = document.createElement('div');
    backdrop.className = 'oc-backdrop';
    backdrop.style.display = 'none';

    const windowEl = document.createElement('div');
    windowEl.className = 'oc-window';
    windowEl.setAttribute('role', 'dialog');
    windowEl.setAttribute('aria-modal', 'true');
    // Focusable by script, so focus always has somewhere inside the dialog to land.
    windowEl.tabIndex = -1;
    backdrop.appendChild(windowEl);

    backdrop.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
      if (event.target === backdrop) {
        this.close();
      }
    });

    // Firewall keyboard events inside the modal so X/Bluesky single-key shortcuts never fire behind it.
    const firewallKey = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.type === 'keydown') {
        this.handleModalKeyDown(event);
      }
    };

    backdrop.addEventListener('keydown', firewallKey);
    backdrop.addEventListener('keyup', firewallKey);
    backdrop.addEventListener('keypress', firewallKey);

    shadow.appendChild(backdrop);
    (document.documentElement || document.body).appendChild(host);

    this.host = host;
    this.shadow = shadow;
    this.backdrop = backdrop;
    this.windowEl = windowEl;
  }

  private handleModalKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (this.searchOpen && this.searchQuery.length > 0) {
        this.searchQuery = '';
        this.render();
        this.focusSearchInput();
        return;
      }
      if (this.searchOpen) {
        this.searchOpen = false;
        this.render();
        return;
      }
      this.close();
      return;
    }

    if (event.key === 'Tab') {
      this.trapTab(event);
      return;
    }

    const activeTag = (this.shadow?.activeElement as HTMLElement | null)?.tagName;
    const inInput = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

    if (
      (event.key === '/' && !inInput) ||
      ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')
    ) {
      event.preventDefault();
      this.searchOpen = true;
      this.render();
      this.focusSearchInput();
      return;
    }

    if (!inInput && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      const claims = this.getFilteredClaims();
      if (claims.length === 0) return;
      event.preventDefault();
      const currentIdx = Math.max(
        0,
        claims.findIndex((c) => c.id === this.selectedClaimId),
      );
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const nextIdx = (currentIdx + delta + claims.length) % claims.length;
      const nextClaim = claims[nextIdx];
      if (nextClaim) {
        const focusKey = this.focusedKey();
        this.selectedClaimId = nextClaim.id;
        this.criteriaExpanded = false;
        this.render();
        // Keep keyboard focus on the claim the arrows moved to.
        if (focusKey === null || focusKey === 'window' || focusKey.startsWith('claim:')) {
          const item = this.findByFocusKey(`claim:${nextClaim.id}`);
          item?.focus({ preventScroll: true });
          item?.scrollIntoView({ block: 'nearest' });
        }
      }
    }
  }

  /** The focus key of the focused element inside the dialog, 'window' for the dialog itself, or null. */
  private focusedKey(): string | null {
    const active = this.shadow?.activeElement ?? null;
    if (!active) return null;
    return active.getAttribute('data-oc-focus') ?? 'window';
  }

  private findByFocusKey(key: string): HTMLElement | null {
    if (!this.windowEl) return null;
    for (const el of Array.from(this.windowEl.querySelectorAll<HTMLElement>('[data-oc-focus]'))) {
      if (el.getAttribute('data-oc-focus') === key) return el;
    }
    return null;
  }

  /** Puts focus back where it was after the dialog's contents were rebuilt. */
  private restoreFocus(key: string | null): void {
    if (key === null || !this.isOpen) return;
    const target = (key === 'window' ? null : this.findByFocusKey(key)) ?? this.windowEl;
    target?.focus({ preventScroll: true });
  }

  private focusableElements(): HTMLElement[] {
    if (!this.windowEl) return [];
    return Array.from(this.windowEl.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
      (el) => !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0,
    );
  }

  /** Tab and Shift+Tab cycle through the dialog's controls and never leave it. */
  private trapTab(event: KeyboardEvent): void {
    const focusables = this.focusableElements();
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (!first || !last) {
      event.preventDefault();
      this.windowEl?.focus({ preventScroll: true });
      return;
    }
    const active = (this.shadow?.activeElement as HTMLElement | null) ?? null;
    const index = active ? focusables.indexOf(active) : -1;
    if (event.shiftKey) {
      if (index <= 0) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      }
    } else if (index === -1 || index === focusables.length - 1) {
      event.preventDefault();
      first.focus({ preventScroll: true });
    }
  }

  /** While the dialog is open, focus that lands on the page behind it is brought back. */
  private handleGlobalFocusIn = (event: FocusEvent): void => {
    if (!this.isOpen || !this.host || !this.windowEl) return;
    if (event.composedPath().includes(this.host)) return;
    // If the host page keeps taking focus back (its own focus trap), stop contesting it.
    const now = Date.now();
    this.focusPulls = this.focusPulls.filter((at) => now - at < FOCUS_PULL_WINDOW_MS);
    if (this.focusPulls.length >= FOCUS_PULL_LIMIT) return;
    this.focusPulls.push(now);
    const target =
      this.shadow?.querySelector<HTMLElement>('[data-oc-close="1"]') ?? this.windowEl;
    target.focus({ preventScroll: true });
  };

  private clearCloseTimer(): void {
    if (this.closeTimer !== null) {
      window.clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
  }

  private prefersReducedMotion(): boolean {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  private lockScroll(): void {
    if (this.prevBodyOverflow === null && document.body) {
      const scrollbarWidth = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
      this.prevBodyOverflow = document.body.style.overflow;
      this.prevBodyPaddingRight = document.body.style.paddingRight;
      if (scrollbarWidth > 0) {
        const currentPad = parseFloat(window.getComputedStyle(document.body).paddingRight) || 0;
        document.body.style.paddingRight = `${currentPad + scrollbarWidth}px`;
      }
      document.body.style.overflow = 'hidden';
    }
    if (this.prevHtmlOverflow === null && document.documentElement) {
      this.prevHtmlOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = 'hidden';
    }
  }

  private unlockScroll(): void {
    if (this.prevBodyOverflow !== null && document.body) {
      document.body.style.overflow = this.prevBodyOverflow;
      document.body.style.paddingRight = this.prevBodyPaddingRight ?? '';
      this.prevBodyOverflow = null;
      this.prevBodyPaddingRight = null;
    }
    if (this.prevHtmlOverflow !== null && document.documentElement) {
      document.documentElement.style.overflow = this.prevHtmlOverflow;
      this.prevHtmlOverflow = null;
    }
  }

  private handleGlobalKeyDown = (event: KeyboardEvent): void => {
    if (!this.isOpen) return;
    // If the event targets inside our Shadow DOM, let it descend cleanly and be handled once by `firewallKey`.
    if (this.host && event.composedPath().includes(this.host)) {
      return;
    }
    // Focus is outside our modal while open: intercept shortcuts and stop them reaching the host app.
    event.stopPropagation();
    if (event.type === 'keydown') {
      this.handleModalKeyDown(event);
    }
  };

  public open(options: DeepViewOpenOptions): void {
    this.clearCloseTimer();
    this.ensureMounted();
    if (!this.backdrop || !this.windowEl) return;

    const cached = getCachedSubjectDetail(options.subject.slug);
    this.surface = options.surface;
    this.subject = withClaimIds(cached ?? options.subject);
    this.selectedCategory = options.initialCategory ?? null;
    this.searchOpen = false;
    this.searchQuery = '';
    this.criteriaExpanded = false;
    this.offlineError = false;
    this.loadingDetail = !cached;
    this.restoreFocusTo = options.restoreFocusTo ?? null;

    const initialClaims = this.getFilteredClaims();
    this.selectedClaimId = initialClaims[0]?.id ?? null;

    this.isOpen = true;
    this.backdrop.setAttribute('data-theme', this.surface);
    this.backdrop.style.pointerEvents = 'auto';
    this.backdrop.style.display = 'flex';
    this.backdrop.setAttribute('data-open', 'false');
    this.lockScroll();
    this.render();

    document.addEventListener('keydown', this.handleGlobalKeyDown, true);
    document.addEventListener('keyup', this.handleGlobalKeyDown, true);
    document.addEventListener('keypress', this.handleGlobalKeyDown, true);
    document.addEventListener('focusin', this.handleGlobalFocusIn, true);
    this.focusPulls = [];

    // Commit initial off-frame keyframe before toggling data-open so the entry transition never skips.
    void this.backdrop.offsetWidth;
    window.requestAnimationFrame(() => {
      if (this.isOpen && this.backdrop) {
        this.backdrop.setAttribute('data-open', 'true');
        const closeBtn = this.shadow?.querySelector<HTMLButtonElement>('[data-oc-close="1"]');
        closeBtn?.focus({ preventScroll: true });
      }
    });

    // Fetch full live record (all claims, rationales, criteria, evidence, avatar) if not already fresh.
    const seq = ++this.openRequestSeq;
    if (!cached) {
      void this.loadFullDetail(options.subject.slug, seq, false, false);
    }
  }

  private async loadFullDetail(
    slug: string,
    seq: number,
    force: boolean,
    renderLoading = true,
  ): Promise<void> {
    this.loadingDetail = true;
    this.offlineError = false;
    if (renderLoading) {
      this.render();
    }

    const result = await fetchSubjectDetail(slug, { force });
    if (!this.isOpen || seq !== this.openRequestSeq) return;

    this.loadingDetail = false;
    if (result.subject) {
      this.subject = withClaimIds(result.subject);
      this.offlineError = false;
      const filtered = this.getFilteredClaims();
      if (!filtered.some((c) => c.id === this.selectedClaimId)) {
        this.selectedClaimId = filtered[0]?.id ?? null;
      }
    } else if (result.offline) {
      this.offlineError = true;
    }
    this.render();
  }

  public close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.openRequestSeq += 1;
    this.clearCloseTimer();
    document.removeEventListener('keydown', this.handleGlobalKeyDown, true);
    document.removeEventListener('keyup', this.handleGlobalKeyDown, true);
    document.removeEventListener('keypress', this.handleGlobalKeyDown, true);
    document.removeEventListener('focusin', this.handleGlobalFocusIn, true);

    const target = this.restoreFocusTo;
    this.restoreFocusTo = null;
    if (target && target.isConnected) {
      target.focus({ preventScroll: true });
    }

    if (!this.backdrop) {
      this.unlockScroll();
      return;
    }

    // Immediately let clicks pass through to the page behind while the exit animation plays.
    this.backdrop.style.pointerEvents = 'none';
    this.backdrop.setAttribute('data-open', 'false');

    const finishClose = () => {
      this.closeTimer = null;
      if (this.isOpen) return;
      if (this.backdrop) {
        this.backdrop.style.display = 'none';
      }
      this.unlockScroll();
    };

    if (this.prefersReducedMotion()) {
      finishClose();
    } else {
      this.closeTimer = window.setTimeout(finishClose, 165);
    }
  }

  public destroy(): void {
    this.clearCloseTimer();
    this.close();
    this.clearCloseTimer();
    this.unlockScroll();
    if (this.host) {
      this.host.remove();
    }
    this.host = null;
    this.shadow = null;
    this.backdrop = null;
    this.windowEl = null;
  }

  private focusSearchInput(): void {
    window.requestAnimationFrame(() => {
      const input = this.shadow?.querySelector<HTMLInputElement>('.oc-sb-search-input');
      input?.focus();
    });
  }

  private getFilteredClaims(): Claim[] {
    const claims = this.subject?.claims ?? [];
    const q = this.searchQuery.trim().toLowerCase();
    return claims.filter((claim) => {
      if (this.selectedCategory && (claim.type ?? '').toLowerCase() !== this.selectedCategory) {
        return false;
      }
      if (!q) return true;
      const hay = `${claim.quote ?? ''} ${claim.proposition ?? ''} ${claim.source_title ?? ''} ${claim.rationale ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }

  private buildAvatar(subject: Subject, size: 'sm' | 'md' | 'default' = 'default'): HTMLDivElement {
    const wrap = document.createElement('div');
    wrap.className =
      size === 'sm'
        ? 'oc-avatar oc-avatar--sm'
        : size === 'md'
          ? 'oc-avatar oc-avatar--md'
          : 'oc-avatar';
    const src = resolveAssetUrl(subject.avatar);
    if (src) {
      // The one request the page itself makes for the extension: the person's picture, from
      // opencred.ai only (resolveAssetUrl refuses any other host), sent without a referrer.
      const img = document.createElement('img');
      img.referrerPolicy = 'no-referrer';
      img.alt = '';
      img.src = src;
      img.addEventListener('error', () => {
        wrap.replaceChildren(document.createTextNode(initialsForName(subject.name)));
      });
      wrap.appendChild(img);
    } else {
      wrap.textContent = initialsForName(subject.name);
    }
    return wrap;
  }

  private render(): void {
    if (!this.windowEl || !this.subject) return;
    const subject = this.subject;
    const display = scoreDisplay(subject);
    const filteredClaims = this.getFilteredClaims();
    if (!filteredClaims.some((c) => c.id === this.selectedClaimId)) {
      this.selectedClaimId = filteredClaims[0]?.id ?? null;
    }
    const activeClaim = filteredClaims.find((c) => c.id === this.selectedClaimId) ?? null;

    // Rebuilding removes the focused element. Remember which control had focus so it can be given
    // back to its replacement instead of falling through to the page behind the dialog.
    const focusKey = this.focusedKey();

    this.windowEl.setAttribute('aria-label', `${subject.name} opencred record`);
    this.windowEl.replaceChildren();

    // --- LEFT SIDEBAR (V3 winning concept, refined per Noah's c-82sqqv) ---
    const sidebar = document.createElement('aside');
    sidebar.className = 'oc-sidebar';

    // Top row: avatar + name + overall score + bare search icon
    const sbHead = document.createElement('div');
    sbHead.className = 'oc-sb-head';

    const sbPerson = document.createElement('div');
    sbPerson.className = 'oc-sb-person';
    sbPerson.appendChild(this.buildAvatar(subject, 'default'));

    const nameEl = document.createElement('span');
    nameEl.className = 'oc-sb-name';
    nameEl.textContent = subject.name;
    sbPerson.appendChild(nameEl);

    // A number only when the record supports one; otherwise the reason, in words.
    const scoreWrap = document.createElement('span');
    if (display.kind === 'score') {
      scoreWrap.className = 'oc-sb-score';
      scoreWrap.appendChild(createStageMarkSvg(subject.score, 13, this.surface, display.confidence));
      const scoreNum = document.createElement('span');
      scoreNum.textContent = display.text;
      scoreWrap.appendChild(scoreNum);
    } else {
      scoreWrap.className = 'oc-sb-score oc-sb-score--words';
      scoreWrap.setAttribute('data-oc-score-kind', display.kind);
      scoreWrap.textContent = display.label;
    }
    sbPerson.appendChild(scoreWrap);

    const searchBtn = document.createElement('button');
    searchBtn.type = 'button';
    searchBtn.className = 'oc-icon-btn';
    searchBtn.setAttribute('data-oc-focus', 'search-toggle');
    searchBtn.setAttribute('aria-label', 'Search claims');
    searchBtn.setAttribute('aria-pressed', String(this.searchOpen));
    searchBtn.title = 'Search claims (/)';
    searchBtn.appendChild(createSearchSvg(14));
    searchBtn.addEventListener('click', () => {
      this.searchOpen = !this.searchOpen;
      if (!this.searchOpen) {
        this.searchQuery = '';
      }
      this.render();
      if (this.searchOpen) {
        this.focusSearchInput();
      }
    });

    sbHead.appendChild(sbPerson);
    sbHead.appendChild(searchBtn);
    sidebar.appendChild(sbHead);

    // Optional expanded search input
    if (this.searchOpen) {
      const searchWrap = document.createElement('div');
      searchWrap.className = 'oc-sb-search-wrap';

      const searchBox = document.createElement('div');
      searchBox.className = 'oc-sb-search-box';

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'oc-sb-search-input';
      input.setAttribute('data-oc-focus', 'search-input');
      input.placeholder = 'Filter claims...';
      input.value = this.searchQuery;
      input.setAttribute('aria-label', 'Filter claims');
      input.addEventListener('input', () => {
        this.searchQuery = input.value;
        this.renderClaimListOnly();
      });
      searchBox.appendChild(input);

      if (this.searchQuery) {
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'oc-sb-search-clear';
        clearBtn.setAttribute('data-oc-focus', 'search-input');
        clearBtn.setAttribute('aria-label', 'Clear filter');
        clearBtn.appendChild(createCloseSvg(11));
        clearBtn.addEventListener('click', () => {
          this.searchQuery = '';
          this.render();
          this.focusSearchInput();
        });
        searchBox.appendChild(clearBtn);
      }

      searchWrap.appendChild(searchBox);
      sidebar.appendChild(searchWrap);
    }

    // 3-row category score-filter card (no "All" row; none selected = all claims). Only sub-scores
    // the record states as high or medium confidence are listed, and none for an insufficient record.
    const subs = orderedSubScores(subject.sub_scores, { excludeLowConfidence: true }).filter(
      (s) => s.key !== 'guidance',
    );
    if (subs.length > 0 && display.kind !== 'insufficient') {
      const catWrap = document.createElement('div');
      catWrap.className = 'oc-cat-wrap';

      const catCard = document.createElement('div');
      catCard.className = 'oc-cat-card';
      catCard.setAttribute('role', 'group');
      catCard.setAttribute('aria-label', 'Filter by claim type');

      for (const item of subs) {
        const isActive = this.selectedCategory === item.key;
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'oc-cat-row';
        row.setAttribute('aria-pressed', String(isActive));
        row.setAttribute('data-oc-cat', item.key);
        row.setAttribute('data-oc-focus', `cat:${item.key}`);

        const left = document.createElement('span');
        left.className = 'oc-cat-left';
        const label = document.createElement('span');
        label.className = 'oc-cat-label';
        label.textContent = item.label;
        left.appendChild(label);

        if (typeof item.n_resolved === 'number') {
          const count = document.createElement('span');
          count.className = 'oc-cat-count';
          count.textContent = String(Math.round(item.n_resolved));
          left.appendChild(count);
        }

        const right = document.createElement('span');
        right.className = 'oc-cat-right';
        right.appendChild(createStageMarkSvg(item.value, 12, this.surface, item.confidence));
        const val = document.createElement('span');
        val.className = 'oc-cat-score';
        val.style.color = scoreTextColor(item.value, this.surface);
        val.textContent = formatIntegerScore(item.value);
        right.appendChild(val);

        row.appendChild(left);
        row.appendChild(right);
        row.addEventListener('click', () => {
          this.selectedCategory = isActive ? null : item.key;
          this.criteriaExpanded = false;
          this.render();
        });

        catCard.appendChild(row);
      }

      catWrap.appendChild(catCard);
      sidebar.appendChild(catWrap);
    }

    // Claim list
    const listEl = document.createElement('div');
    listEl.className = 'oc-claim-list';
    listEl.setAttribute('role', 'listbox');
    listEl.setAttribute('aria-label', 'Checked claims');
    this.populateClaimList(listEl, filteredClaims);
    sidebar.appendChild(listEl);

    // Pinned sidebar footer
    const sbFoot = document.createElement('div');
    sbFoot.className = 'oc-sb-foot';
    const resolvedCount = Math.max(0, Math.round(subject.n_resolved));
    const totalLoaded = (subject.claims ?? []).length;
    const resolvedSpan = document.createElement('span');
    resolvedSpan.textContent =
      totalLoaded > 0 && totalLoaded < resolvedCount
        ? `${totalLoaded} of ${resolvedCount} resolved`
        : `${resolvedCount} resolved`;
    sbFoot.appendChild(resolvedSpan);

    if (display.kind === 'insufficient') {
      // No range either: with fewer than five resolved claims there is no score to bracket.
      const needSpan = document.createElement('span');
      needSpan.textContent = 'A score needs five';
      sbFoot.appendChild(needSpan);
    } else if (
      Array.isArray(subject.interval_80) &&
      subject.interval_80.length === 2 &&
      Number.isFinite(subject.interval_80[0]) &&
      Number.isFinite(subject.interval_80[1])
    ) {
      const rangeSpan = document.createElement('span');
      rangeSpan.textContent = `80% range ${Math.round(subject.interval_80[0])} to ${Math.round(subject.interval_80[1])}`;
      sbFoot.appendChild(rangeSpan);
    }
    sidebar.appendChild(sbFoot);

    // --- RIGHT CHECK CANVAS (V1 Lightbound craft + embedded source card + real properties) ---
    const canvas = document.createElement('section');
    canvas.className = 'oc-canvas';
    this.populateCanvas(canvas, subject, activeClaim);

    this.windowEl.appendChild(sidebar);
    this.windowEl.appendChild(canvas);

    this.restoreFocus(focusKey);
  }

  private renderClaimListOnly(): void {
    if (!this.windowEl || !this.subject) return;
    const listEl = this.windowEl.querySelector<HTMLDivElement>('.oc-claim-list');
    const canvasEl = this.windowEl.querySelector<HTMLElement>('.oc-canvas');
    if (!listEl || !canvasEl) return;

    const filteredClaims = this.getFilteredClaims();
    if (!filteredClaims.some((c) => c.id === this.selectedClaimId)) {
      this.selectedClaimId = filteredClaims[0]?.id ?? null;
    }
    const activeClaim = filteredClaims.find((c) => c.id === this.selectedClaimId) ?? null;

    listEl.replaceChildren();
    this.populateClaimList(listEl, filteredClaims);
    canvasEl.replaceChildren();
    this.populateCanvas(canvasEl, this.subject, activeClaim);
  }

  private populateClaimList(listEl: HTMLDivElement, claims: Claim[]): void {
    if (claims.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'oc-sb-empty';
      const msg = document.createElement('span');
      msg.textContent = this.loadingDetail ? 'Loading claims...' : 'No matching claims';
      empty.appendChild(msg);

      if (this.selectedCategory || this.searchQuery) {
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'oc-text-btn';
        resetBtn.setAttribute('data-oc-focus', 'clear-filter');
        resetBtn.textContent = 'Clear filter';
        resetBtn.addEventListener('click', () => {
          this.selectedCategory = null;
          this.searchQuery = '';
          this.render();
        });
        empty.appendChild(resetBtn);
      }
      listEl.appendChild(empty);
      return;
    }

    for (const claim of claims) {
      const isSelected = claim.id === this.selectedClaimId;
      const meta = outcomeMeta(claim.outcome, this.surface);

      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'oc-claim-item';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(isSelected));
      item.setAttribute('data-oc-claim-id', claim.id);
      item.setAttribute('data-oc-focus', `claim:${claim.id}`);

      const left = document.createElement('span');
      left.className = 'oc-claim-item-left';

      const dot = document.createElement('span');
      dot.className = 'oc-dot';
      dot.style.backgroundColor = meta.dotColor;
      left.appendChild(dot);

      const title = document.createElement('span');
      title.className = 'oc-claim-title';
      title.textContent = claimSidebarLabel(claim);
      left.appendChild(title);

      item.appendChild(left);

      const yr = extractYear(claim.said_on);
      if (yr) {
        const yearEl = document.createElement('span');
        yearEl.className = 'oc-claim-year';
        yearEl.textContent = yr;
        item.appendChild(yearEl);
      }

      item.addEventListener('click', () => {
        if (this.selectedClaimId === claim.id) return;
        this.selectedClaimId = claim.id;
        this.criteriaExpanded = false;
        this.render();
      });

      listEl.appendChild(item);
    }

    // Transparent note when the dataset only carries a sample of the person's full resolved claims.
    const subject = this.subject;
    if (subject && !this.searchQuery.trim()) {
      let expectedTotal = Math.max(0, Math.round(subject.n_resolved));
      let noun = 'claims';
      if (this.selectedCategory) {
        const sub = orderedSubScores(subject.sub_scores).find((s) => s.key === this.selectedCategory);
        if (sub && typeof sub.n_resolved === 'number') {
          expectedTotal = Math.max(0, Math.round(sub.n_resolved));
          noun = sub.label.toLowerCase();
        }
      }
      if (expectedTotal > claims.length) {
        const note = document.createElement('div');
        note.className = 'oc-sb-sample-note';

        const text = document.createElement('span');
        text.textContent = `Showing ${claims.length} sample ${noun} of ${expectedTotal} resolved`;
        note.appendChild(text);

        const reportUrl =
          isSafeHttpUrl(subject.etak_url) ?? `https://opencred.ai/${encodeURIComponent(subject.slug)}`;
        const link = document.createElement('a');
        link.className = 'oc-sb-sample-link';
        link.setAttribute('data-oc-focus', 'full-report');
        link.href = reportUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.appendChild(document.createTextNode('View full report'));
        link.appendChild(createArrowUpRightSvg(11));
        note.appendChild(link);

        listEl.appendChild(note);
      }
    }
  }

  private populateCanvas(canvas: HTMLElement, subject: Subject, claim: Claim | null): void {
    // Top breadcrumb + icon-only expand & close controls
    const topBar = document.createElement('div');
    topBar.className = 'oc-canvas-top';

    const crumb = document.createElement('div');
    crumb.className = 'oc-breadcrumb';
    crumb.appendChild(createDocSvg(13));
    if (claim) {
      const typeSpan = document.createElement('span');
      typeSpan.textContent = formatClaimTypeLabel(claim.type);
      crumb.appendChild(typeSpan);

      const dateLabel = formatDateHuman(claim.said_on);
      if (dateLabel) {
        const sep = document.createElement('span');
        sep.className = 'oc-breadcrumb-sep';
        sep.textContent = '/';
        crumb.appendChild(sep);

        const cur = document.createElement('span');
        cur.className = 'oc-breadcrumb-current';
        cur.textContent = dateLabel;
        crumb.appendChild(cur);
      }
    } else {
      const cur = document.createElement('span');
      cur.className = 'oc-breadcrumb-current';
      cur.textContent = subject.name;
      crumb.appendChild(cur);
    }

    const controls = document.createElement('div');
    controls.className = 'oc-canvas-controls';

    const openFullLink = document.createElement('a');
    openFullLink.className = 'oc-icon-btn';
    openFullLink.setAttribute('data-oc-focus', 'open-full');
    openFullLink.href = `https://opencred.ai/${encodeURIComponent(subject.slug)}`;
    openFullLink.target = '_blank';
    openFullLink.rel = 'noopener noreferrer';
    openFullLink.setAttribute('aria-label', `Open ${subject.name} on opencred.ai`);
    openFullLink.title = 'Open on opencred.ai';
    openFullLink.appendChild(createExternalSvg(14));
    controls.appendChild(openFullLink);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'oc-icon-btn';
    closeBtn.setAttribute('data-oc-close', '1');
    closeBtn.setAttribute('data-oc-focus', 'close');
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.title = 'Close (Esc)';
    closeBtn.appendChild(createCloseSvg(14));
    closeBtn.addEventListener('click', () => this.close());
    controls.appendChild(closeBtn);

    topBar.appendChild(crumb);
    topBar.appendChild(controls);
    canvas.appendChild(topBar);

    const body = document.createElement('div');
    body.className = 'oc-canvas-body';

    const inner = document.createElement('div');
    inner.className = 'oc-canvas-inner';

    if (this.loadingDetail) {
      const banner = document.createElement('div');
      banner.className = 'oc-status-banner';
      banner.textContent = 'Loading full record from opencred.ai...';
      inner.appendChild(banner);
    } else if (this.offlineError) {
      const banner = document.createElement('div');
      banner.className = 'oc-status-banner';
      const txt = document.createElement('span');
      txt.textContent = 'Showing saved summary (could not reach opencred.ai).';
      banner.appendChild(txt);

      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'oc-text-btn';
      retry.setAttribute('data-oc-focus', 'retry');
      retry.textContent = 'Retry';
      retry.addEventListener('click', () => {
        void this.loadFullDetail(subject.slug, this.openRequestSeq, true);
      });
      banner.appendChild(retry);
      inner.appendChild(banner);
    }

    if (!claim) {
      const empty = document.createElement('div');
      empty.className = 'oc-sb-empty';
      empty.textContent = 'Select a claim from the sidebar to inspect its evidence.';
      inner.appendChild(empty);
      body.appendChild(inner);
      canvas.appendChild(body);
      return;
    }

    // 1. Embedded original source card (X post card or clean source card)
    inner.appendChild(this.buildSourceCard(subject, claim));

    // 2. What happened (rationale bullets with inline numbered citation chips)
    const bullets = parseRationaleBullets(claim.rationale);
    if (bullets.length > 0) {
      const sec = document.createElement('div');
      const head = document.createElement('div');
      head.className = 'oc-sec-head';
      const title = document.createElement('span');
      title.className = 'oc-sec-title';
      title.textContent = 'What happened';
      head.appendChild(title);
      sec.appendChild(head);

      const ul = document.createElement('ul');
      ul.className = 'oc-bullets';
      for (const b of bullets) {
        const li = document.createElement('li');
        li.className = 'oc-bullet';

        const main = document.createElement('div');
        main.className = 'oc-bullet-main';
        const dot = document.createElement('span');
        dot.className = 'oc-bullet-dot';
        const txt = document.createElement('span');
        txt.textContent = b.text;
        main.appendChild(dot);
        main.appendChild(txt);
        li.appendChild(main);

        if (b.citations.length > 0) {
          const cites = document.createElement('span');
          cites.className = 'oc-cite-group';
          for (const num of b.citations) {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'oc-cite-chip';
            chip.setAttribute('aria-label', `Jump to source ${num}`);
            chip.textContent = String(num);
            chip.title = `Jump to source ${num}`;
            chip.addEventListener('click', () => this.flashEvidenceCard(num));
            cites.appendChild(chip);
          }
          li.appendChild(cites);
        }

        ul.appendChild(li);
      }
      sec.appendChild(ul);
      inner.appendChild(sec);
    }

    // 3. Resolution criteria (collapsible chevron row)
    const criteria = summarizeCriteria(claim.resolution_criteria);
    if (criteria.summary) {
      const wrap = document.createElement('div');
      wrap.className = 'oc-criteria';
      wrap.setAttribute('data-expanded', String(this.criteriaExpanded));

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'oc-criteria-btn';
      btn.setAttribute('data-oc-focus', 'criteria');
      btn.setAttribute('aria-expanded', String(this.criteriaExpanded));

      const head = document.createElement('div');
      head.className = 'oc-criteria-head';

      const left = document.createElement('span');
      left.className = 'oc-criteria-left';
      left.appendChild(createChevronRightSvg(12));
      const label = document.createElement('span');
      label.textContent = 'Resolution criteria';
      left.appendChild(label);
      head.appendChild(left);

      const textEl = document.createElement('div');
      textEl.className = 'oc-criteria-text';
      textEl.textContent = this.criteriaExpanded ? criteria.full : criteria.summary;

      btn.appendChild(head);
      btn.appendChild(textEl);
      btn.addEventListener('click', () => {
        this.criteriaExpanded = !this.criteriaExpanded;
        wrap.setAttribute('data-expanded', String(this.criteriaExpanded));
        btn.setAttribute('aria-expanded', String(this.criteriaExpanded));
        textEl.textContent = this.criteriaExpanded ? criteria.full : criteria.summary;
      });

      wrap.appendChild(btn);
      inner.appendChild(wrap);
    }

    // 4. Evidence cards: the sources the record lists for this claim. The count is the number
    //    listed; the record has no field saying a source was verified, so none is claimed.
    const evidence = (claim.evidence ?? []).filter((item) => Boolean(item?.title && isSafeHttpUrl(item.url)));
    if (evidence.length > 0) {
      const sec = document.createElement('div');
      const head = document.createElement('div');
      head.className = 'oc-sec-head';
      const title = document.createElement('span');
      title.className = 'oc-sec-title';
      title.textContent = 'Evidence';
      const count = document.createElement('span');
      count.className = 'oc-sec-meta';
      count.textContent = `${evidence.length} ${evidence.length === 1 ? 'source' : 'sources'}`;
      head.appendChild(title);
      head.appendChild(count);
      sec.appendChild(head);

      const grid = document.createElement('div');
      grid.className = 'oc-evidence-grid';

      evidence.forEach((item, idx) => {
        const safeUrl = isSafeHttpUrl(item.url);
        if (!safeUrl) return;
        const num = idx + 1;

        const card = document.createElement('a');
        card.className = 'oc-evidence-card';
        card.href = safeUrl;
        card.target = '_blank';
        card.rel = 'noopener noreferrer';
        card.setAttribute('data-oc-evidence', String(num));
        card.setAttribute('data-oc-focus', `evidence:${num}`);

        const band = document.createElement('div');
        band.className = 'oc-evidence-band';
        band.appendChild(num % 2 === 0 ? createChartSvg(14) : createDocSvg(14));
        card.appendChild(band);

        const cBody = document.createElement('div');
        cBody.className = 'oc-evidence-body';

        const badge = document.createElement('span');
        badge.className = 'oc-evidence-num';
        badge.textContent = String(num);
        cBody.appendChild(badge);

        const metaWrap = document.createElement('div');
        metaWrap.className = 'oc-evidence-meta-wrap';

        const cTitle = document.createElement('div');
        cTitle.className = 'oc-evidence-title';
        cTitle.textContent = item.title;
        metaWrap.appendChild(cTitle);

        const hostLabel = extractHostLabel(safeUrl);
        const pubDate = formatDateMonthYear(item.published);
        const subParts = [hostLabel, pubDate].filter(Boolean).join(', ');
        if (subParts) {
          const cSub = document.createElement('div');
          cSub.className = 'oc-evidence-sub';
          cSub.textContent = subParts;
          metaWrap.appendChild(cSub);
        }

        cBody.appendChild(metaWrap);
        card.appendChild(cBody);
        grid.appendChild(card);
      });

      sec.appendChild(grid);
      inner.appendChild(sec);
    }

    // 5. How the claim was checked: the record's own words (claim.checked.text), nothing added.
    inner.appendChild(this.buildChecksTray(subject, claim));

    body.appendChild(inner);
    canvas.appendChild(body);
  }

  private buildSourceCard(subject: Subject, claim: Claim): HTMLDivElement {
    const card = document.createElement('div');
    card.className = 'oc-source-card';

    const sourceKind = detectSourceKind(claim.source_url);
    const safeSourceUrl = isSafeHttpUrl(claim.source_url);
    const hostLabel = extractHostLabel(safeSourceUrl);
    const dateLabel = formatDateHuman(claim.said_on);
    const meta = outcomeMeta(claim.outcome, this.surface);
    const outcomeTone = (() => {
      const k = (claim.outcome ?? '').toLowerCase();
      if (k === 'true' || k === 'mostly_true') return 'good';
      if (k === 'false' || k === 'mostly_false') return 'bad';
      return 'neutral';
    })();
    const isSocial = sourceKind === 'x' || sourceKind === 'bluesky';

    const main = document.createElement('div');
    main.className = 'oc-source-main';

    const head = document.createElement('div');
    head.className = 'oc-source-head';

    const author = document.createElement('div');
    author.className = isSocial ? 'oc-source-author oc-source-author--social' : 'oc-source-author';

    if (isSocial) {
      author.appendChild(this.buildAvatar(subject, 'md'));

      const lines = document.createElement('div');
      lines.className = 'oc-source-lines';

      const nameEl = document.createElement('span');
      nameEl.className = 'oc-source-name';
      nameEl.textContent = subject.name;
      lines.appendChild(nameEl);

      const sub = document.createElement('div');
      sub.className = 'oc-source-sub';
      const handleStr =
        sourceKind === 'x' && subject.x_handle
          ? `@${subject.x_handle}`
          : sourceKind === 'bluesky' && subject.bluesky_handle
            ? `@${subject.bluesky_handle}`
            : hostLabel;
      if (handleStr) {
        const hEl = document.createElement('span');
        hEl.textContent = handleStr;
        sub.appendChild(hEl);
      }
      if (handleStr && dateLabel) {
        const dot = document.createElement('span');
        dot.className = 'oc-source-sub-dot';
        dot.textContent = '·';
        sub.appendChild(dot);
      }
      if (dateLabel) {
        const dEl = document.createElement('span');
        dEl.textContent = dateLabel;
        sub.appendChild(dEl);
      }
      if (sub.childNodes.length > 0) {
        lines.appendChild(sub);
      }

      author.appendChild(lines);
    } else {
      const tile = document.createElement('div');
      tile.className = 'oc-source-tile';
      const isVideo =
        hostLabel === 'youtube.com' || hostLabel === 'youtu.be' || hostLabel === 'vimeo.com';
      const isAudio =
        hostLabel.includes('spotify.com') ||
        hostLabel.includes('podcasts.apple.com') ||
        /\bpodcast\b/i.test(claim.source_title ?? '');
      tile.appendChild(isVideo ? createPlaySvg(13) : isAudio ? createMicSvg(13) : createDocSvg(14));
      author.appendChild(tile);

      const lines = document.createElement('div');
      lines.className = 'oc-source-lines';

      const titleEl = document.createElement('span');
      titleEl.className = 'oc-source-name';
      titleEl.textContent = claim.source_title || hostLabel || 'Original source';
      lines.appendChild(titleEl);

      const sub = document.createElement('div');
      sub.className = 'oc-source-sub';
      if (hostLabel) {
        const hEl = document.createElement('span');
        hEl.textContent = hostLabel;
        sub.appendChild(hEl);
      }
      if (hostLabel && dateLabel) {
        const dot = document.createElement('span');
        dot.className = 'oc-source-sub-dot';
        dot.textContent = '·';
        sub.appendChild(dot);
      }
      if (dateLabel) {
        const dEl = document.createElement('span');
        dEl.textContent = dateLabel;
        sub.appendChild(dEl);
      }
      if (sub.childNodes.length > 0) {
        lines.appendChild(sub);
      }

      author.appendChild(lines);
    }

    head.appendChild(author);

    if (safeSourceUrl) {
      const ext = document.createElement('a');
      ext.className = 'oc-source-ext';
      ext.setAttribute('data-oc-focus', 'source');
      ext.href = safeSourceUrl;
      ext.target = '_blank';
      ext.rel = 'noopener noreferrer';
      ext.setAttribute('aria-label', 'Open original source');
      ext.title = 'Open original source';
      ext.appendChild(sourceKind === 'x' ? createXLogoSvg(13) : createArrowUpRightSvg(13));
      head.appendChild(ext);
    }

    main.appendChild(head);

    const quote = document.createElement('p');
    quote.className = isSocial ? 'oc-source-quote' : 'oc-source-quote oc-source-quote--excerpt';
    quote.textContent = claim.quote || claim.proposition || '';
    main.appendChild(quote);

    card.appendChild(main);

    const foot = document.createElement('div');
    foot.className = 'oc-source-foot';

    const footLeft = document.createElement('div');
    footLeft.className = 'oc-source-foot-left';

    const verdictPill = document.createElement('span');
    verdictPill.className = 'oc-verdict-pill';
    verdictPill.setAttribute('data-tone', outcomeTone);
    verdictPill.style.color = meta.textColor;
    const vDot = document.createElement('span');
    vDot.className = 'oc-dot';
    vDot.style.backgroundColor = meta.dotColor;
    verdictPill.appendChild(vDot);
    verdictPill.appendChild(document.createTextNode(meta.label));
    footLeft.appendChild(verdictPill);

    if (claim.quote_verified) {
      const verified = document.createElement('span');
      verified.className = 'oc-verified-tag';
      const checkWrap = document.createElement('span');
      checkWrap.className = 'oc-verified-check';
      checkWrap.appendChild(createCheckSvg(12));
      verified.appendChild(checkWrap);
      verified.appendChild(document.createTextNode('Quote verified'));
      footLeft.appendChild(verified);
    }

    foot.appendChild(footLeft);

    // Agreement is stated only for a claim with two or more verdicts (see judgesLabel).
    const judgesText = judgesLabel(claim);
    if (judgesText) {
      const judgesTag = document.createElement('span');
      judgesTag.className = 'oc-judges-tag';
      judgesTag.textContent = judgesText;
      foot.appendChild(judgesTag);
    }

    card.appendChild(foot);
    return card;
  }

  private buildChecksTray(subject: Subject, claim: Claim): HTMLDivElement {
    const sec = document.createElement('div');

    const head = document.createElement('div');
    head.className = 'oc-sec-head';
    const title = document.createElement('span');
    title.className = 'oc-sec-title';
    // The record says who checked a claim (volunteers' agents, or an import); the heading
    // does not assume either.
    title.textContent = 'How this was checked';
    head.appendChild(title);

    if (claim.checked && claim.checked.verdicts > 0) {
      const count = document.createElement('span');
      count.className = 'oc-sec-meta';
      count.textContent = `${claim.checked.verdicts} ${claim.checked.verdicts === 1 ? 'verdict' : 'verdicts'}`;
      head.appendChild(count);
    }
    sec.appendChild(head);

    const tray = document.createElement('div');
    tray.className = 'oc-tray';

    const card = document.createElement('div');
    card.className = 'oc-tray-card';

    if (claim.checked?.text) {
      const row = document.createElement('div');
      row.className = 'oc-tray-row';
      const left = document.createElement('span');
      left.textContent = claim.checked.text;
      row.appendChild(left);

      if (claim.checked.model_families && claim.checked.model_families.length > 0) {
        const right = document.createElement('span');
        right.className = 'oc-tray-muted';
        right.textContent = claim.checked.model_families.join(', ');
        row.appendChild(right);
      }
      card.appendChild(row);
    }

    if (claim.disagreement_note) {
      const noteRow = document.createElement('div');
      noteRow.className = 'oc-tray-row';
      noteRow.textContent = claim.disagreement_note;
      card.appendChild(noteRow);
    }

    const foot = document.createElement('div');
    foot.className = 'oc-tray-foot';

    const fullLink = document.createElement('a');
    fullLink.className = 'oc-tray-link';
    fullLink.setAttribute('data-oc-focus', 'all-claims');
    fullLink.href = `https://opencred.ai/${encodeURIComponent(subject.slug)}`;
    fullLink.target = '_blank';
    fullLink.rel = 'noopener noreferrer';
    fullLink.textContent = 'Full record on opencred.ai';
    foot.appendChild(fullLink);

    const agentLink = document.createElement('a');
    agentLink.className = 'oc-tray-link';
    agentLink.setAttribute('data-oc-focus', 'connect');
    // "How to contribute" on the About page: the line to paste into an agent, and the Connect agent button.
    agentLink.href = 'https://opencred.ai/about#contribute';
    agentLink.target = '_blank';
    agentLink.rel = 'noopener noreferrer';
    agentLink.appendChild(document.createTextNode('Check with your agent'));
    agentLink.appendChild(createArrowUpRightSvg(11));
    foot.appendChild(agentLink);

    card.appendChild(foot);
    tray.appendChild(card);
    sec.appendChild(tray);
    return sec;
  }

  private flashEvidenceCard(num: number): void {
    const target = this.shadow?.querySelector<HTMLElement>(`[data-oc-evidence="${num}"]`);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    target.setAttribute('data-flash', 'true');
    window.setTimeout(() => {
      target.removeAttribute('data-flash');
    }, 900);
  }
}
