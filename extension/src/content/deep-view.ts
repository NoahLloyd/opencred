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
  parseRationaleParts,
  resolveAssetUrl,
  summarizeCriteria,
} from '../lib/format';
import {
  createOutcomeMarkSvg,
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

function createWaveformSvg(size = 14): SVGSVGElement {
  return createSvgElement('0 0 16 16', size, size, [
    { attrs: { d: 'M2.5 6.5v3M5.25 4v8M8 2.5v11M10.75 4.75v6.5M13.5 6.5v3', stroke: 'currentColor', 'stroke-width': '1.4', 'stroke-linecap': 'round' } },
  ]);
}

function createOpencredMarkSvg(size = 15): SVGSVGElement {
  return createSvgElement('0 0 20 20', size, size, [
    { tag: 'circle', attrs: { cx: '10', cy: '10', r: '8.25', stroke: 'currentColor', 'stroke-width': '1.6' } },
    { attrs: { d: 'M10 10V4.5A5.5 5.5 0 1 1 6.2 14Z', fill: 'currentColor' } },
  ]);
}

const CLAUDE_PATH =
  'M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z';

const OPENAI_PATH =
  'M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z';

const GEMINI_PATH =
  'M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z';

function createAgentClusterEl(): HTMLSpanElement {
  const cluster = document.createElement('span');
  cluster.className = 'oc-agent-cluster';
  cluster.setAttribute('aria-hidden', 'true');

  const specs: Array<{ cls: string; d: string; fill: string; evenodd?: boolean }> = [
    { cls: 'oc-agent-dot oc-agent-dot--claude', d: CLAUDE_PATH, fill: '#D97757' },
    { cls: 'oc-agent-dot oc-agent-dot--openai', d: OPENAI_PATH, fill: 'currentColor', evenodd: true },
    { cls: 'oc-agent-dot oc-agent-dot--gemini', d: GEMINI_PATH, fill: '#4F7CF0' },
  ];

  for (const spec of specs) {
    const dot = document.createElement('span');
    dot.className = spec.cls;
    dot.appendChild(
      createSvgElement('0 0 24 24', 10, 10, [
        {
          attrs: {
            d: spec.d,
            fill: spec.fill,
            ...(spec.evenodd ? { 'fill-rule': 'evenodd' } : {}),
          },
        },
      ]),
    );
    cluster.appendChild(dot);
  }
  return cluster;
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
  overscroll-behavior: contain;
  touch-action: none;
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
  --oc-sidebar-bg: #FAFAFA;
  --oc-canvas-bg: #FFFFFF;
  --oc-card-bg: #FFFFFF;
  --oc-card-border: #EAEAEA;
  --oc-card-shadow: 0 1px 2px rgba(0, 0, 0, 0.025);
  --oc-tray-bg: #F7F7F7;
  --oc-hover-bg: rgba(0, 0, 0, 0.04);
  --oc-active-card-bg: #FFFFFF;
  --oc-active-card-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
  --oc-border: #EBEBEB;
  --oc-hairline: #EFEFEF;
  --oc-row-hairline: #F3F3F3;
  --oc-btn-border: #E2E2E2;
  --oc-btn-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
  --oc-ink-1: #1C1C1C;
  --oc-ink-2: #333333;
  --oc-ink-3: #6B6B6B;
  --oc-ink-4: #8A8A8A;
  --oc-ink-5: #A3A3A3;
  --oc-x-ink: #0F1419;
  --oc-x-muted: #536471;
  --oc-chip-bg: #F3F3F3;
  --oc-chip-ink: #6B6B6B;
  --oc-avatar-ring: rgba(0, 0, 0, 0.08);
  --oc-avatar-bg: #EDEDED;
  --oc-focus: rgba(28, 28, 28, 0.28);
  --oc-flash-ring: rgba(28, 28, 28, 0.16);
  --oc-scroll-thumb: rgba(0, 0, 0, 0.14);
  --oc-dot-ring: #FFFFFF;
  --oc-dot-claude: #FBF3EE;
  --oc-dot-openai: #F3F3F3;
  --oc-dot-gemini: #EEF3FE;
}

.oc-backdrop[data-theme="dark"] {
  --oc-backdrop: rgba(0, 0, 0, 0.64);
  --oc-win-bg: #111111;
  --oc-win-border: rgba(255, 255, 255, 0.09);
  --oc-win-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 28px 72px rgba(0, 0, 0, 0.78);
  --oc-sidebar-bg: #161616;
  --oc-canvas-bg: #111111;
  --oc-card-bg: #1C1C1C;
  --oc-card-border: rgba(255, 255, 255, 0.09);
  --oc-card-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
  --oc-tray-bg: #171717;
  --oc-hover-bg: rgba(255, 255, 255, 0.055);
  --oc-active-card-bg: #222222;
  --oc-active-card-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
  --oc-border: rgba(255, 255, 255, 0.085);
  --oc-hairline: rgba(255, 255, 255, 0.075);
  --oc-row-hairline: rgba(255, 255, 255, 0.055);
  --oc-btn-border: rgba(255, 255, 255, 0.13);
  --oc-btn-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
  --oc-ink-1: #F2F2F2;
  --oc-ink-2: #CCCCCC;
  --oc-ink-3: #999999;
  --oc-ink-4: #7A7A7A;
  --oc-ink-5: #666666;
  --oc-x-ink: #F2F2F2;
  --oc-x-muted: #8A8A8A;
  --oc-chip-bg: rgba(255, 255, 255, 0.08);
  --oc-chip-ink: #A3A3A3;
  --oc-avatar-ring: rgba(255, 255, 255, 0.12);
  --oc-avatar-bg: #262626;
  --oc-focus: rgba(255, 255, 255, 0.30);
  --oc-flash-ring: rgba(255, 255, 255, 0.24);
  --oc-scroll-thumb: rgba(255, 255, 255, 0.16);
  --oc-dot-ring: #1C1C1C;
  --oc-dot-claude: #2E221D;
  --oc-dot-openai: #262626;
  --oc-dot-gemini: #1E2433;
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
  overscroll-behavior: contain;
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

.oc-avatar--xs {
  width: 18px;
  height: 18px;
  font-size: 8.5px;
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

.oc-avatar--lg {
  width: 38px;
  height: 38px;
  font-size: 13px;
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
  overscroll-behavior: contain;
  touch-action: pan-y;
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
  overscroll-behavior: contain;
  touch-action: pan-y;
  padding: 24px 40px 20px;
  display: flex;
  flex-direction: column;
}

.oc-canvas-inner {
  width: 100%;
  max-width: 620px;
  margin: 0 auto;
  flex: 1;
  display: flex;
  flex-direction: column;
}

.oc-canvas-stack {
  display: flex;
  flex-direction: column;
  gap: 20px;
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

/* Part 1 — Unified V2-E recessed claim tray (zero opencred chrome inside) */
.oc-claim-tray {
  background: var(--oc-tray-bg);
  border: 1px solid var(--oc-border);
  border-radius: 14px;
  padding: 5px;
}

.oc-claim-card {
  background: var(--oc-card-bg);
  border: 1px solid var(--oc-card-border);
  border-radius: 10px;
  box-shadow: var(--oc-card-shadow);
  padding: 15px 17px 14px;
}

.oc-claim-card--quote {
  padding: 16px 18px;
}

.oc-x-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.oc-x-author {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.oc-x-names {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.oc-x-name {
  font-size: 14.5px;
  font-weight: 700;
  line-height: 19px;
  letter-spacing: -0.01em;
  color: var(--oc-x-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.oc-x-handle {
  font-size: 13.5px;
  font-weight: 400;
  line-height: 18px;
  color: var(--oc-x-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.oc-x-logo {
  color: var(--oc-x-ink);
  flex-shrink: 0;
  margin-top: 1px;
}

.oc-x-body {
  margin: 11px 0 0;
  font-size: 14.5px;
  font-weight: 400;
  line-height: 21px;
  color: var(--oc-x-ink);
  user-select: text;
}

.oc-quote-body {
  margin: 0;
  font-size: 14.5px;
  font-weight: 500;
  line-height: 22px;
  letter-spacing: -0.015em;
  color: var(--oc-ink-1);
  text-wrap: balance;
  user-select: text;
}

.oc-claim-foot {
  padding: 8px 12px 4px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 11.5px;
  line-height: 16px;
}

.oc-claim-foot-left {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex: 1;
  color: var(--oc-ink-3);
}

.oc-claim-foot-speaker {
  font-weight: 500;
  color: var(--oc-ink-1);
  white-space: nowrap;
  flex-shrink: 0;
}

.oc-claim-foot-source {
  color: var(--oc-ink-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.oc-claim-foot-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--oc-ink-4);
  text-decoration: none;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  flex-shrink: 0;
  border-radius: 4px;
  transition: color 110ms ease;
}

.oc-claim-foot-link:hover,
.oc-claim-foot-link:focus-visible {
  color: var(--oc-ink-1);
  outline: none;
}

.oc-claim-foot-date {
  color: var(--oc-ink-4);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  flex-shrink: 0;
}

/* Part 2 — Open verdict header + plainspoken explanation */
.oc-verdict-sec {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.oc-verdict-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.oc-verdict-title-wrap {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.oc-verdict-title {
  font-size: 15px;
  font-weight: 600;
  line-height: 20px;
  letter-spacing: -0.015em;
  color: var(--oc-ink-1);
}

.oc-agent-cta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 7px;
  background: var(--oc-card-bg);
  border: 1px solid var(--oc-btn-border);
  box-shadow: var(--oc-btn-shadow);
  font-size: 11.5px;
  font-weight: 500;
  line-height: 15px;
  color: var(--oc-ink-1);
  text-decoration: none;
  white-space: nowrap;
  flex-shrink: 0;
  transition: background-color 110ms ease, border-color 110ms ease;
}

.oc-agent-cta:hover,
.oc-agent-cta:focus-visible {
  background: var(--oc-tray-bg);
  outline: none;
}

.oc-agent-cta:focus-visible {
  box-shadow: 0 0 0 2px var(--oc-focus);
}

.oc-rationale {
  margin: 0;
  font-size: 13px;
  font-weight: 400;
  line-height: 21px;
  color: var(--oc-ink-2);
  user-select: text;
}

.oc-inline-cite {
  all: unset;
  box-sizing: border-box;
  display: inline;
  margin-left: 3px;
  font-size: 11px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--oc-ink-4);
  cursor: pointer;
  border-radius: 3px;
  padding: 0 2px;
  transition: color 100ms ease, background-color 100ms ease;
}

.oc-inline-cite:hover,
.oc-inline-cite:focus-visible {
  color: var(--oc-ink-1);
  background: var(--oc-hover-bg);
  outline: none;
}

/* Part 3 — Single calm V2-E expandable agent consensus card */
.oc-agents-tray {
  background: var(--oc-tray-bg);
  border: 1px solid var(--oc-border);
  border-radius: 12px;
  padding: 4px;
}

.oc-agents-card {
  background: var(--oc-card-bg);
  border: 1px solid var(--oc-card-border);
  border-radius: 8px;
  box-shadow: var(--oc-card-shadow);
  overflow: hidden;
}

.oc-agents-btn {
  all: unset;
  box-sizing: border-box;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  cursor: pointer;
  transition: background-color 100ms ease;
}

.oc-agents-btn:hover {
  background: var(--oc-hover-bg);
}

.oc-agents-btn:focus-visible {
  box-shadow: inset 0 0 0 2px var(--oc-focus);
}

.oc-agents-btn-left {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.oc-agents-primary {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--oc-ink-1);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.oc-agents-btn-right {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.oc-agents-models {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 11.5px;
  color: var(--oc-ink-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.oc-agent-cluster {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  color: var(--oc-ink-1);
}

.oc-agent-dot {
  width: 18px;
  height: 18px;
  border-radius: 999px;
  border: 1.5px solid var(--oc-dot-ring);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.oc-agent-dot + .oc-agent-dot {
  margin-left: -4px;
}

.oc-agent-dot--claude {
  background: var(--oc-dot-claude);
}

.oc-agent-dot--openai {
  background: var(--oc-dot-openai);
}

.oc-agent-dot--gemini {
  background: var(--oc-dot-gemini);
}

.oc-agents-body {
  border-top: 1px solid var(--oc-hairline);
}

.oc-agents-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 14px;
  font-size: 12px;
  line-height: 1.45;
  color: var(--oc-ink-2);
  border-bottom: 1px solid var(--oc-row-hairline);
  user-select: text;
}

.oc-agents-row:last-child {
  border-bottom: none;
}

.oc-agents-row-lead {
  display: inline-flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.oc-agents-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 12px 3px;
  font-size: 11.5px;
}

.oc-agents-foot-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 500;
  color: var(--oc-ink-3);
  text-decoration: none;
}

.oc-agents-foot-link:hover,
.oc-agents-foot-link:focus-visible {
  color: var(--oc-ink-1);
  outline: none;
}

.oc-agents-foot-muted {
  color: var(--oc-ink-4);
}

.oc-chevron {
  color: var(--oc-ink-5);
  transition: transform 140ms cubic-bezier(0.16, 1, 0.3, 1);
}

.oc-agents-tray[data-expanded="true"] .oc-chevron,
.oc-criteria-wrap[data-expanded="true"] .oc-chevron {
  transform: rotate(90deg);
}

/* Part 4 — Classic airy hairline Sources list */
.oc-sources-sec {
  display: flex;
  flex-direction: column;
}

.oc-sources-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 7px;
  border-bottom: 1px solid var(--oc-hairline);
}

.oc-sources-title {
  font-size: 12px;
  font-weight: 500;
  color: var(--oc-ink-4);
}

.oc-sources-count {
  font-size: 11.5px;
  color: var(--oc-ink-5);
  font-variant-numeric: tabular-nums;
}

.oc-source-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  padding: 6px 2px;
  border-bottom: 1px solid var(--oc-row-hairline);
  text-decoration: none;
  color: inherit;
  border-radius: 5px;
  transition: background-color 100ms ease, box-shadow 180ms ease;
}

.oc-source-row:last-child {
  border-bottom: none;
}

.oc-source-row:hover,
.oc-source-row:focus-visible {
  background: var(--oc-hover-bg);
  outline: none;
}

.oc-source-row[data-flash="true"] {
  box-shadow: 0 0 0 2px var(--oc-flash-ring);
}

.oc-source-row-icon {
  color: var(--oc-ink-5);
  flex-shrink: 0;
}

.oc-source-row-title {
  flex: 1;
  min-width: 0;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--oc-ink-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.oc-source-row-host {
  font-size: 11.5px;
  color: var(--oc-ink-4);
  white-space: nowrap;
  flex-shrink: 0;
}

.oc-source-row-date {
  font-size: 11.5px;
  color: var(--oc-ink-4);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  min-width: 56px;
  text-align: right;
  flex-shrink: 0;
}

.oc-source-row-arrow {
  color: var(--oc-ink-5);
  flex-shrink: 0;
}

/* Part 5 — Quiet Criteria & Provenance Footer */
.oc-foot-meta {
  border-top: 1px solid var(--oc-hairline);
  padding-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.oc-foot-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.oc-criteria-btn {
  all: unset;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 500;
  color: var(--oc-ink-3);
  cursor: pointer;
  border-radius: 4px;
  transition: color 100ms ease;
}

.oc-criteria-btn:hover,
.oc-criteria-btn:focus-visible {
  color: var(--oc-ink-1);
  outline: none;
}

.oc-criteria-btn:focus-visible {
  box-shadow: 0 0 0 2px var(--oc-focus);
}

.oc-criteria-body {
  padding-left: 19px;
  font-size: 12px;
  line-height: 1.55;
  color: var(--oc-ink-3);
  user-select: text;
}

.oc-foot-provenance {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  font-size: 11.5px;
  color: var(--oc-ink-4);
}

.oc-foot-link {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11.5px;
  line-height: 16px;
  color: var(--oc-ink-4);
  text-decoration: none;
  transition: color 100ms ease;
}

.oc-foot-link:hover,
.oc-foot-link:focus-visible {
  color: var(--oc-ink-1);
  outline: none;
}

/* Part 6 — Bottom receipt pager */
.oc-receipt-nav {
  margin-top: auto;
  padding-top: 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  font-size: 11.5px;
  color: var(--oc-ink-4);
  font-variant-numeric: tabular-nums;
}

.oc-receipt-next {
  all: unset;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 65%;
  color: var(--oc-ink-3);
  cursor: pointer;
  border-radius: 4px;
  transition: color 100ms ease;
}

.oc-receipt-next:hover,
.oc-receipt-next:focus-visible {
  color: var(--oc-ink-1);
  outline: none;
}

.oc-receipt-next:focus-visible {
  box-shadow: 0 0 0 2px var(--oc-focus);
}

.oc-receipt-next-label {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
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
    padding: 18px 20px 20px;
  }
  .oc-source-row-host {
    display: none;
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
  private checksExpanded = false;
  private loadingDetail = false;
  private offlineError = false;
  private restoreFocusTo: HTMLElement | null = null;
  private scrollLocked = false;
  private renderedClaimId: string | null = null;
  private renderedFilterKey = '';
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
      event.preventDefault();
      const claims = this.getFilteredClaims();
      if (claims.length === 0) return;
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
        this.checksExpanded = false;
        this.render();
        // Keep keyboard focus on the claim the arrows moved to.
        if (focusKey === null || focusKey === 'window' || focusKey.startsWith('claim:')) {
          const item = this.findByFocusKey(`claim:${nextClaim.id}`);
          item?.focus({ preventScroll: true });
          item?.scrollIntoView({ block: 'nearest' });
        }
      }
      return;
    }

    if (!inInput && (event.key === 'PageDown' || event.key === 'PageUp')) {
      event.preventDefault();
      const body = this.windowEl?.querySelector<HTMLElement>('.oc-canvas-body');
      if (body) {
        const step = Math.max(120, Math.round(body.clientHeight * 0.85));
        body.scrollBy({ top: event.key === 'PageDown' ? step : -step });
      }
      return;
    }

    if (!inInput && (event.key === 'Home' || event.key === 'End')) {
      event.preventDefault();
      const body = this.windowEl?.querySelector<HTMLElement>('.oc-canvas-body');
      if (body) {
        body.scrollTop = event.key === 'Home' ? 0 : body.scrollHeight;
      }
      return;
    }

    if (!inInput && event.key === ' ' && activeTag !== 'BUTTON' && activeTag !== 'A') {
      event.preventDefault();
      const body = this.windowEl?.querySelector<HTMLElement>('.oc-canvas-body');
      if (body) {
        const step = Math.max(120, Math.round(body.clientHeight * 0.85));
        body.scrollBy({ top: event.shiftKey ? -step : step });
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

  private findScrollableInModal(event: Event): HTMLElement | null {
    if (!this.windowEl) return null;
    const path = event.composedPath();
    if (!path.includes(this.windowEl)) return null;

    for (const node of path) {
      if (node === this.windowEl) break;
      if (!(node instanceof HTMLElement)) continue;
      const style = window.getComputedStyle(node);
      const canVert =
        (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
        node.scrollHeight > node.clientHeight;
      const canHoriz =
        (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
        node.scrollWidth > node.clientWidth;
      if (canVert || canHoriz) return node;
    }
    return null;
  }

  private handleWheel = (event: WheelEvent): void => {
    if (!this.isOpen) return;
    // Allow browser pinch-zoom gestures.
    if (event.ctrlKey) return;

    const scroller = this.findScrollableInModal(event);
    if (!scroller) {
      event.preventDefault();
      return;
    }

    const canScrollY =
      event.deltaY !== 0 &&
      scroller.scrollHeight > scroller.clientHeight &&
      ((event.deltaY < 0 && scroller.scrollTop > 0) ||
        (event.deltaY > 0 && scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 0.5));
    const canScrollX =
      event.deltaX !== 0 &&
      scroller.scrollWidth > scroller.clientWidth &&
      ((event.deltaX < 0 && scroller.scrollLeft > 0) ||
        (event.deltaX > 0 && scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 0.5));

    if (!canScrollY && !canScrollX) {
      event.preventDefault();
    }
  };

  private handleTouchMove = (event: TouchEvent): void => {
    if (!this.isOpen) return;
    if (!this.findScrollableInModal(event)) {
      event.preventDefault();
    }
  };

  /**
   * Blocks background scroll without mutating html/body overflow. On React Native Web sites
   * (X, Bluesky) where html and body are height: 100%, setting overflow: hidden on both collapses
   * the viewport scroll height to 100vh and jumps the feed back to the top.
   */
  private lockScroll(): void {
    if (this.scrollLocked) return;
    this.scrollLocked = true;
    window.addEventListener('wheel', this.handleWheel, { capture: true, passive: false });
    window.addEventListener('touchmove', this.handleTouchMove, { capture: true, passive: false });
  }

  private unlockScroll(): void {
    if (!this.scrollLocked) return;
    this.scrollLocked = false;
    window.removeEventListener('wheel', this.handleWheel, true);
    window.removeEventListener('touchmove', this.handleTouchMove, true);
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
    this.checksExpanded = false;
    this.offlineError = false;
    this.loadingDetail = !cached;
    this.restoreFocusTo = options.restoreFocusTo ?? null;
    this.renderedClaimId = null;
    this.renderedFilterKey = '';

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

    this.unlockScroll();

    if (!this.backdrop) {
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
      input?.focus({ preventScroll: true });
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

  private buildAvatar(
    subject: Subject,
    size: 'xs' | 'sm' | 'md' | 'lg' | 'default' = 'default',
  ): HTMLDivElement {
    const wrap = document.createElement('div');
    wrap.className = size === 'default' ? 'oc-avatar' : `oc-avatar oc-avatar--${size}`;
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

    // Rebuilding removes the focused element and resets scroll containers. Remember which control
    // had focus and where the sidebar list and reading canvas were scrolled so clicking a claim or
    // toggling checks never jumps back to the top.
    const focusKey = this.focusedKey();
    const prevListScrollTop = this.windowEl.querySelector<HTMLElement>('.oc-claim-list')?.scrollTop ?? 0;
    const prevCanvasScrollTop = this.windowEl.querySelector<HTMLElement>('.oc-canvas-body')?.scrollTop ?? 0;
    const nextFilterKey = `${subject.slug}\0${this.selectedCategory ?? ''}\0${this.searchQuery.trim().toLowerCase()}`;
    const sameFilter = nextFilterKey === this.renderedFilterKey;
    const sameClaim = sameFilter && this.selectedClaimId === this.renderedClaimId;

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
          this.checksExpanded = false;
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

    // --- RIGHT CHECK CANVAS (Clean · 1 / 2 / 3 unified layout) ---
    const canvas = document.createElement('section');
    canvas.className = 'oc-canvas';
    this.populateCanvas(canvas, subject, activeClaim, filteredClaims);

    this.windowEl.appendChild(sidebar);
    this.windowEl.appendChild(canvas);

    if (sameFilter && prevListScrollTop > 0) {
      listEl.scrollTop = prevListScrollTop;
    }
    if (sameClaim && prevCanvasScrollTop > 0) {
      const canvasBody = canvas.querySelector<HTMLElement>('.oc-canvas-body');
      if (canvasBody) {
        canvasBody.scrollTop = prevCanvasScrollTop;
      }
    }
    this.renderedClaimId = this.selectedClaimId;
    this.renderedFilterKey = nextFilterKey;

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
    listEl.scrollTop = 0;
    this.populateClaimList(listEl, filteredClaims);
    canvasEl.replaceChildren();
    this.populateCanvas(canvasEl, this.subject, activeClaim, filteredClaims);
    this.renderedClaimId = this.selectedClaimId;
    this.renderedFilterKey = `${this.subject.slug}\0${this.selectedCategory ?? ''}\0${this.searchQuery.trim().toLowerCase()}`;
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
        this.checksExpanded = false;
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

  private populateCanvas(
    canvas: HTMLElement,
    subject: Subject,
    claim: Claim | null,
    filteredClaims: Claim[],
  ): void {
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

    const stack = document.createElement('div');
    stack.className = 'oc-canvas-stack';

    // Part 1: Recessed claim tray (X/Bluesky post card or non-social quote card; zero opencred chrome inside)
    stack.appendChild(this.buildClaimTray(subject, claim));

    // Part 2: Open verdict header + Check with your agent CTA + plainspoken explanation
    stack.appendChild(this.buildVerdictSection(claim));

    // Part 3: Calm expandable agent consensus row (shown only when the record reports checks/disagreement)
    const agentsTray = this.buildAgentsTray(subject, claim);
    if (agentsTray) {
      stack.appendChild(agentsTray);
    }

    // Part 4: Classic airy hairline Sources list
    const sourcesSec = this.buildSourcesSection(claim);
    if (sourcesSec) {
      stack.appendChild(sourcesSec);
    }

    // Part 5: Quiet collapsible resolution criteria & provenance footer
    const footMeta = this.buildFooterMeta(subject, claim);
    if (footMeta) {
      stack.appendChild(footMeta);
    }

    inner.appendChild(stack);

    // Part 6: Pinned bottom receipt pager
    if (filteredClaims.length > 1) {
      inner.appendChild(this.buildReceiptNav(filteredClaims, claim));
    }

    body.appendChild(inner);
    canvas.appendChild(body);
  }

  private buildClaimTray(subject: Subject, claim: Claim): HTMLDivElement {
    const tray = document.createElement('div');
    tray.className = 'oc-claim-tray';

    const sourceKind = detectSourceKind(claim.source_url);
    const safeSourceUrl = isSafeHttpUrl(claim.source_url);
    const hostLabel = extractHostLabel(safeSourceUrl);
    const dateLabel = formatDateHuman(claim.said_on);
    const isSocial = sourceKind === 'x' || sourceKind === 'bluesky';
    const rawText = (claim.quote || claim.proposition || '').trim();

    const card = document.createElement('div');
    card.className = isSocial ? 'oc-claim-card' : 'oc-claim-card oc-claim-card--quote';

    const foot = document.createElement('div');
    foot.className = 'oc-claim-foot';

    const footLeft = document.createElement('div');
    footLeft.className = 'oc-claim-foot-left';

    if (isSocial) {
      const head = document.createElement('div');
      head.className = 'oc-x-head';

      const author = document.createElement('div');
      author.className = 'oc-x-author';
      author.appendChild(this.buildAvatar(subject, 'lg'));

      const names = document.createElement('div');
      names.className = 'oc-x-names';

      const nameEl = document.createElement('span');
      nameEl.className = 'oc-x-name';
      nameEl.textContent = subject.name;
      names.appendChild(nameEl);

      const handleStr =
        sourceKind === 'x' && subject.x_handle
          ? `@${subject.x_handle}`
          : sourceKind === 'bluesky' && subject.bluesky_handle
            ? `@${subject.bluesky_handle}`
            : hostLabel;
      if (handleStr) {
        const handleEl = document.createElement('span');
        handleEl.className = 'oc-x-handle';
        handleEl.textContent = handleStr;
        names.appendChild(handleEl);
      }

      author.appendChild(names);
      head.appendChild(author);

      if (sourceKind === 'x') {
        const logoWrap = document.createElement('span');
        logoWrap.className = 'oc-x-logo';
        logoWrap.appendChild(createXLogoSvg(18));
        head.appendChild(logoWrap);
      }

      card.appendChild(head);

      const postBody = document.createElement('p');
      postBody.className = 'oc-x-body';
      postBody.textContent = rawText;
      card.appendChild(postBody);

      const postKind = document.createElement('span');
      postKind.textContent = sourceKind === 'x' ? 'Post on X' : 'Post on Bluesky';
      footLeft.appendChild(postKind);

      if (handleStr) {
        const handleMeta = document.createElement('span');
        handleMeta.className = 'oc-claim-foot-source';
        handleMeta.textContent = handleStr;
        footLeft.appendChild(handleMeta);
      }
    } else {
      const stripped = rawText.replace(/^[“"]|[”"]$/g, '').trim();
      const quoteBody = document.createElement('p');
      quoteBody.className = 'oc-quote-body';
      quoteBody.textContent = stripped ? `\u201C${stripped}\u201D` : '';
      card.appendChild(quoteBody);

      const isAudio =
        hostLabel.includes('spotify.com') ||
        hostLabel.includes('podcasts.apple.com') ||
        /\bpodcast\b/i.test(claim.source_title ?? '');
      if (isAudio) {
        footLeft.appendChild(createWaveformSvg(14));
      } else {
        footLeft.appendChild(this.buildAvatar(subject, 'xs'));
      }

      const speaker = document.createElement('span');
      speaker.className = 'oc-claim-foot-speaker';
      speaker.textContent = subject.name;
      footLeft.appendChild(speaker);

      const sourceLabel = claim.source_title || hostLabel;
      if (sourceLabel) {
        const sourceMeta = document.createElement('span');
        sourceMeta.className = 'oc-claim-foot-source';
        sourceMeta.textContent = sourceLabel;
        footLeft.appendChild(sourceMeta);
      }
    }

    tray.appendChild(card);
    foot.appendChild(footLeft);

    if (safeSourceUrl) {
      const link = document.createElement('a');
      link.className = 'oc-claim-foot-link';
      link.setAttribute('data-oc-focus', 'source');
      link.href = safeSourceUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.setAttribute('aria-label', 'Open original source');
      link.appendChild(
        document.createTextNode(dateLabel || (isSocial ? 'Original post' : 'Original source')),
      );
      link.appendChild(createArrowUpRightSvg(11));
      foot.appendChild(link);
    } else if (dateLabel) {
      const dateEl = document.createElement('span');
      dateEl.className = 'oc-claim-foot-date';
      dateEl.textContent = dateLabel;
      foot.appendChild(dateEl);
    }

    tray.appendChild(foot);
    return tray;
  }

  private buildVerdictSection(claim: Claim): HTMLDivElement {
    const sec = document.createElement('div');
    sec.className = 'oc-verdict-sec';

    const meta = outcomeMeta(claim.outcome, this.surface);

    const head = document.createElement('div');
    head.className = 'oc-verdict-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'oc-verdict-title-wrap';
    titleWrap.appendChild(createOutcomeMarkSvg(claim.outcome, 15, this.surface));

    const title = document.createElement('span');
    title.className = 'oc-verdict-title';
    title.textContent = meta.label;
    titleWrap.appendChild(title);
    head.appendChild(titleWrap);

    const cta = document.createElement('a');
    cta.className = 'oc-agent-cta';
    cta.setAttribute('data-oc-focus', 'connect');
    cta.href = 'https://opencred.ai/about#contribute';
    cta.target = '_blank';
    cta.rel = 'noopener noreferrer';
    cta.appendChild(document.createTextNode('Check with your agent'));
    cta.appendChild(createArrowUpRightSvg(11));
    head.appendChild(cta);

    sec.appendChild(head);

    const parts = parseRationaleParts(claim.rationale);
    if (parts.length > 0) {
      const p = document.createElement('p');
      p.className = 'oc-rationale';
      for (const part of parts) {
        if (part.kind === 'text') {
          p.appendChild(document.createTextNode(part.text));
        } else {
          for (const num of part.nums) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'oc-inline-cite';
            btn.setAttribute('aria-label', `Jump to source ${num}`);
            btn.title = `Jump to source ${num}`;
            btn.textContent = `[${num}]`;
            btn.addEventListener('click', () => this.flashEvidenceCard(num));
            p.appendChild(btn);
          }
        }
      }
      sec.appendChild(p);
    }

    return sec;
  }

  private buildAgentsTray(subject: Subject, claim: Claim): HTMLDivElement | null {
    // Only render when the record actually reports verdicts, provenance, or disagreement.
    if (!claim.checked && claim.judges_disagree !== true && !claim.disagreement_note) {
      return null;
    }

    const primaryText = judgesLabel(claim) || claim.checked?.text || '';
    if (!primaryText && !claim.disagreement_note) {
      return null;
    }

    const families = claim.checked?.model_families ?? [];
    const isImportedWithoutModels =
      claim.checked?.source === 'etak_import' && families.length === 0;

    const tray = document.createElement('div');
    tray.className = 'oc-agents-tray';
    tray.setAttribute('data-expanded', String(this.checksExpanded));

    const card = document.createElement('div');
    card.className = 'oc-agents-card';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'oc-agents-btn';
    btn.setAttribute('data-oc-focus', 'checks-toggle');
    btn.setAttribute('aria-expanded', String(this.checksExpanded));

    const left = document.createElement('span');
    left.className = 'oc-agents-btn-left';
    left.appendChild(isImportedWithoutModels ? createOpencredMarkSvg(15) : createAgentClusterEl());

    const primary = document.createElement('span');
    primary.className = 'oc-agents-primary';
    primary.textContent = primaryText;
    left.appendChild(primary);
    btn.appendChild(left);

    const right = document.createElement('span');
    right.className = 'oc-agents-btn-right';
    if (families.length > 0) {
      const modelsEl = document.createElement('span');
      modelsEl.className = 'oc-agents-models';
      for (const family of families) {
        const famEl = document.createElement('span');
        famEl.textContent = family;
        modelsEl.appendChild(famEl);
      }
      right.appendChild(modelsEl);
    }
    right.appendChild(createChevronRightSvg(12));
    btn.appendChild(right);

    btn.addEventListener('click', () => {
      this.checksExpanded = !this.checksExpanded;
      this.render();
    });

    card.appendChild(btn);

    if (this.checksExpanded) {
      const body = document.createElement('div');
      body.className = 'oc-agents-body';

      let rowsAdded = 0;

      if (claim.checked?.text) {
        const row = document.createElement('div');
        row.className = 'oc-agents-row';

        const lead = document.createElement('span');
        lead.className = 'oc-agents-row-lead';
        lead.appendChild(createOutcomeMarkSvg(claim.outcome, 12, this.surface));
        const txt = document.createElement('span');
        txt.textContent = claim.checked.text;
        lead.appendChild(txt);
        row.appendChild(lead);

        body.appendChild(row);
        rowsAdded += 1;
      }

      if (claim.disagreement_note) {
        const noteRow = document.createElement('div');
        noteRow.className = 'oc-agents-row';

        const lead = document.createElement('span');
        lead.className = 'oc-agents-row-lead';
        lead.appendChild(createOutcomeMarkSvg('unresolvable', 12, this.surface));
        const txt = document.createElement('span');
        txt.textContent = claim.disagreement_note;
        lead.appendChild(txt);
        noteRow.appendChild(lead);

        body.appendChild(noteRow);
        rowsAdded += 1;
      }

      if (rowsAdded === 0) {
        const fallbackRow = document.createElement('div');
        fallbackRow.className = 'oc-agents-row';
        fallbackRow.textContent = primaryText;
        body.appendChild(fallbackRow);
      }

      card.appendChild(body);
    }

    tray.appendChild(card);

    if (this.checksExpanded) {
      const foot = document.createElement('div');
      foot.className = 'oc-agents-foot';

      const fullLink = document.createElement('a');
      fullLink.className = 'oc-agents-foot-link';
      fullLink.setAttribute('data-oc-focus', 'all-claims');
      fullLink.href = `https://opencred.ai/${encodeURIComponent(subject.slug)}`;
      fullLink.target = '_blank';
      fullLink.rel = 'noopener noreferrer';
      fullLink.appendChild(document.createTextNode('Full record on opencred.ai'));
      fullLink.appendChild(createArrowUpRightSvg(11));
      foot.appendChild(fullLink);

      const sourceNote = document.createElement('span');
      sourceNote.className = 'oc-agents-foot-muted';
      sourceNote.textContent =
        claim.checked?.source === 'etak_import' ? 'Imported record' : 'Independent checks';
      foot.appendChild(sourceNote);

      tray.appendChild(foot);
    }

    return tray;
  }

  private buildSourcesSection(claim: Claim): HTMLDivElement | null {
    // The count is the number of sources listed; the record does not claim each source was verified.
    const evidence = (claim.evidence ?? []).filter((item) =>
      Boolean(item?.title && isSafeHttpUrl(item.url)),
    );
    if (evidence.length === 0) {
      return null;
    }

    const sec = document.createElement('div');
    sec.className = 'oc-sources-sec';

    const head = document.createElement('div');
    head.className = 'oc-sources-head';

    const title = document.createElement('span');
    title.className = 'oc-sources-title';
    title.textContent = 'Sources';

    const count = document.createElement('span');
    count.className = 'oc-sources-count';
    count.textContent = `${evidence.length} ${evidence.length === 1 ? 'source' : 'sources'}`;

    head.appendChild(title);
    head.appendChild(count);
    sec.appendChild(head);

    evidence.forEach((item, idx) => {
      const safeUrl = isSafeHttpUrl(item.url);
      if (!safeUrl) return;
      const num = idx + 1;

      const row = document.createElement('a');
      row.className = 'oc-source-row';
      row.href = safeUrl;
      row.target = '_blank';
      row.rel = 'noopener noreferrer';
      row.setAttribute('data-oc-evidence', String(num));
      row.setAttribute('data-oc-focus', `evidence:${num}`);

      const icon = document.createElement('span');
      icon.className = 'oc-source-row-icon';
      icon.appendChild(createDocSvg(13));
      row.appendChild(icon);

      const rTitle = document.createElement('span');
      rTitle.className = 'oc-source-row-title';
      rTitle.textContent = item.title;
      row.appendChild(rTitle);

      const hostLabel = extractHostLabel(safeUrl);
      if (hostLabel) {
        const hostEl = document.createElement('span');
        hostEl.className = 'oc-source-row-host';
        hostEl.textContent = hostLabel;
        row.appendChild(hostEl);
      }

      const pubDate = formatDateMonthYear(item.published);
      if (pubDate) {
        const dateEl = document.createElement('span');
        dateEl.className = 'oc-source-row-date';
        dateEl.textContent = pubDate;
        row.appendChild(dateEl);
      }

      const arrow = document.createElement('span');
      arrow.className = 'oc-source-row-arrow';
      arrow.appendChild(createArrowUpRightSvg(11));
      row.appendChild(arrow);

      sec.appendChild(row);
    });

    return sec;
  }

  private buildFooterMeta(subject: Subject, claim: Claim): HTMLDivElement | null {
    const criteria = summarizeCriteria(claim.resolution_criteria);
    const safeArchiveUrl = isSafeHttpUrl(claim.source_archive_url);
    const sourceKind = detectSourceKind(claim.source_url);
    const isSocial = sourceKind === 'x' || sourceKind === 'bluesky';

    const wrap = document.createElement('div');
    wrap.className = 'oc-foot-meta oc-criteria-wrap';
    wrap.setAttribute('data-expanded', String(this.criteriaExpanded));

    const row = document.createElement('div');
    row.className = 'oc-foot-row';

    let bodyEl: HTMLDivElement | null = null;

    if (criteria.full) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'oc-criteria-btn';
      btn.setAttribute('data-oc-focus', 'criteria');
      btn.setAttribute('aria-expanded', String(this.criteriaExpanded));
      btn.appendChild(createChevronRightSvg(12));
      const label = document.createElement('span');
      label.textContent = 'Resolution criteria';
      btn.appendChild(label);

      bodyEl = document.createElement('div');
      bodyEl.className = 'oc-criteria-body';
      bodyEl.textContent = criteria.full;
      bodyEl.hidden = !this.criteriaExpanded;

      btn.addEventListener('click', () => {
        this.criteriaExpanded = !this.criteriaExpanded;
        wrap.setAttribute('data-expanded', String(this.criteriaExpanded));
        btn.setAttribute('aria-expanded', String(this.criteriaExpanded));
        if (bodyEl) {
          bodyEl.hidden = !this.criteriaExpanded;
        }
      });

      row.appendChild(btn);
    } else {
      const fullLink = document.createElement('a');
      fullLink.className = 'oc-foot-link';
      fullLink.setAttribute('data-oc-focus', 'all-claims');
      fullLink.href = `https://opencred.ai/${encodeURIComponent(subject.slug)}`;
      fullLink.target = '_blank';
      fullLink.rel = 'noopener noreferrer';
      fullLink.appendChild(document.createTextNode('Full record on opencred.ai'));
      fullLink.appendChild(createArrowUpRightSvg(11));
      row.appendChild(fullLink);
    }

    const prov = document.createElement('div');
    prov.className = 'oc-foot-provenance';

    if (claim.quote_verified) {
      const verified = document.createElement('span');
      verified.textContent = 'Quote verified';
      prov.appendChild(verified);
    }

    if (safeArchiveUrl) {
      const archiveLink = document.createElement('a');
      archiveLink.className = 'oc-foot-link';
      archiveLink.setAttribute('data-oc-focus', 'archive');
      archiveLink.href = safeArchiveUrl;
      archiveLink.target = '_blank';
      archiveLink.rel = 'noopener noreferrer';
      archiveLink.appendChild(
        document.createTextNode(isSocial ? 'Archived post' : 'Archived source'),
      );
      archiveLink.appendChild(createArrowUpRightSvg(11));
      prov.appendChild(archiveLink);
    } else if (criteria.full) {
      const fullLink = document.createElement('a');
      fullLink.className = 'oc-foot-link';
      fullLink.setAttribute('data-oc-focus', 'all-claims');
      fullLink.href = `https://opencred.ai/${encodeURIComponent(subject.slug)}`;
      fullLink.target = '_blank';
      fullLink.rel = 'noopener noreferrer';
      fullLink.appendChild(document.createTextNode('Full record'));
      fullLink.appendChild(createArrowUpRightSvg(11));
      prov.appendChild(fullLink);
    }

    if (prov.childNodes.length > 0) {
      row.appendChild(prov);
    }

    wrap.appendChild(row);
    if (bodyEl) {
      wrap.appendChild(bodyEl);
    }

    return wrap;
  }

  private buildReceiptNav(filteredClaims: Claim[], activeClaim: Claim): HTMLDivElement {
    const nav = document.createElement('div');
    nav.className = 'oc-receipt-nav';

    const idx = Math.max(
      0,
      filteredClaims.findIndex((c) => c.id === activeClaim.id),
    );
    const nextClaim = filteredClaims[(idx + 1) % filteredClaims.length];

    const pos = document.createElement('span');
    pos.textContent = `${idx + 1} of ${filteredClaims.length} receipts`;
    nav.appendChild(pos);

    if (nextClaim) {
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'oc-receipt-next';
      nextBtn.setAttribute('data-oc-focus', 'next-receipt');

      const label = document.createElement('span');
      label.className = 'oc-receipt-next-label';
      label.textContent = `Next: ${claimSidebarLabel(nextClaim)}`;
      nextBtn.appendChild(label);

      const arrow = document.createElement('span');
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '\u2192';
      nextBtn.appendChild(arrow);

      nextBtn.addEventListener('click', () => {
        this.selectedClaimId = nextClaim.id;
        this.criteriaExpanded = false;
        this.checksExpanded = false;
        this.render();
        const item = this.findByFocusKey(`claim:${nextClaim.id}`);
        item?.scrollIntoView({ block: 'nearest' });
      });

      nav.appendChild(nextBtn);
    }

    return nav;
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
