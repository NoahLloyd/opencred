import type {
  Claim,
  ConfidenceLevel,
  Interval80,
  SubScoreKey,
  SubScores,
  SubScoreValue,
  Subject,
} from './types';

export type SurfaceTheme = 'dark' | 'light';

export interface OrderedSubScore {
  key: SubScoreKey;
  label: string;
  value: number;
  confidence: ConfidenceLevel;
  n_resolved?: number;
  interval_80?: Interval80 | null;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

export function normalizeConfidence(confidence?: ConfidenceLevel): ConfidenceLevel {
  if (confidence === 'low' || confidence === 'medium' || confidence === 'high') {
    return confidence;
  }
  return 'high';
}

export function shouldShowInlineMark(subject: Pick<Subject, 'confidence'>): boolean {
  return normalizeConfidence(subject.confidence) !== 'low';
}

// Pure neutral + semantic palette matching opencred canonical Paper tokens.
export const COLORS = {
  goodDark: '#34D399',
  goodLight: '#16A34A',
  goodLightText: '#15803D',
  neutralDark: '#D4D4D4',
  neutralLight: '#4A4A4A',
  unresolvableDark: '#7A7A82',
  unresolvableLight: '#A3A3A3',
  lowDark: '#F59E0B',
  lowLight: '#D97706',
  lowLightText: '#D97706',
} as const;

export const SUB_SCORE_ORDER: Array<{ key: SubScoreKey; label: string }> = [
  { key: 'factual', label: 'Factual' },
  { key: 'promise', label: 'Promises' },
  { key: 'prediction', label: 'Predictions' },
  { key: 'guidance', label: 'Guidance' },
];

export function scoreColor(score: number, surface: SurfaceTheme = 'dark'): string {
  if (score >= 75) return surface === 'dark' ? COLORS.goodDark : COLORS.goodLight;
  if (score >= 65) return surface === 'dark' ? COLORS.neutralDark : COLORS.neutralLight;
  return surface === 'dark' ? COLORS.lowDark : COLORS.lowLight;
}

export function scoreTextColor(score: number, surface: SurfaceTheme = 'dark'): string {
  if (score >= 75) return surface === 'dark' ? COLORS.goodDark : COLORS.goodLightText;
  if (score >= 65) return surface === 'dark' ? '#F2F2F2' : '#1C1C1C';
  return surface === 'dark' ? COLORS.lowDark : COLORS.lowLightText;
}

export function outcomeMeta(
  outcome: string,
  surface: SurfaceTheme = 'dark',
): { label: string; dotColor: string; textColor: string } {
  const isLight = surface === 'light';
  const goodDot = isLight ? COLORS.goodLight : COLORS.goodDark;
  const lowDot = isLight ? COLORS.lowLight : COLORS.lowDark;
  const neutralDot = isLight ? COLORS.unresolvableLight : COLORS.unresolvableDark;
  switch ((outcome ?? '').toLowerCase()) {
    case 'true':
      return {
        label: 'Resolved true',
        dotColor: goodDot,
        textColor: isLight ? COLORS.goodLightText : COLORS.goodDark,
      };
    case 'mostly_true':
      return {
        label: 'Mostly true',
        dotColor: goodDot,
        textColor: isLight ? COLORS.goodLightText : COLORS.goodDark,
      };
    case 'mixed':
      return {
        label: 'Mixed',
        dotColor: neutralDot,
        textColor: isLight ? '#6B6B6B' : '#A0A0A8',
      };
    case 'mostly_false':
      return {
        label: 'Mostly false',
        dotColor: lowDot,
        textColor: isLight ? COLORS.lowLightText : COLORS.lowDark,
      };
    case 'false':
      return {
        label: 'Resolved false',
        dotColor: lowDot,
        textColor: isLight ? COLORS.lowLightText : COLORS.lowDark,
      };
    case 'unresolvable':
      return {
        label: 'Unresolvable',
        dotColor: neutralDot,
        textColor: isLight ? '#6B6B6B' : '#8A8A93',
      };
    default:
      return {
        label: 'Mixed',
        dotColor: neutralDot,
        textColor: isLight ? '#6B6B6B' : '#A0A0A8',
      };
  }
}

/**
 * Clockwise pie wedge inside the r=3.5 inner circle of the 14x14 StageMark,
 * starting at 12 o'clock.
 */
export function pieWedgePath(share: number): string {
  const clamped = Math.max(0, Math.min(1, share));
  if (clamped <= 0 || clamped >= 1) return '';
  const angle = clamped * 2 * Math.PI;
  const x = round2(7 + 3.5 * Math.sin(angle));
  const y = round2(7 - 3.5 * Math.cos(angle));
  return `M7 7V3.5A3.5 3.5 0 ${clamped > 0.5 ? 1 : 0} 1 ${x} ${y}Z`;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function createStageMarkSvg(
  score: number,
  size: number,
  surface: SurfaceTheme = 'dark',
  confidence: ConfidenceLevel = 'high',
  colorOverride?: string,
): SVGSVGElement {
  const color = colorOverride ?? scoreColor(score, surface);
  const share = Math.max(0, Math.min(1, score / 100));
  const isMedium = normalizeConfidence(confidence) === 'medium';

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 14 14');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.style.display = 'block';
  svg.style.flexShrink = '0';

  const ring = document.createElementNS(SVG_NS, 'circle');
  ring.setAttribute('cx', '7');
  ring.setAttribute('cy', '7');
  ring.setAttribute('r', '5.5');
  ring.setAttribute('fill', 'none');
  ring.setAttribute('stroke', color);
  ring.setAttribute('stroke-width', '1.5');
  if (isMedium) {
    ring.setAttribute('pathLength', '16');
    ring.setAttribute('stroke-dasharray', '1.15 0.85');
    ring.setAttribute('stroke-dashoffset', '0.5');
  }
  svg.appendChild(ring);

  if (share >= 0.995) {
    const full = document.createElementNS(SVG_NS, 'circle');
    full.setAttribute('cx', '7');
    full.setAttribute('cy', '7');
    full.setAttribute('r', '3.5');
    full.setAttribute('fill', color);
    if (isMedium) {
      full.setAttribute('fill-opacity', '0.80');
    }
    full.setAttribute('stroke', 'none');
    svg.appendChild(full);
  } else if (share > 0.005) {
    const wedge = document.createElementNS(SVG_NS, 'path');
    wedge.setAttribute('d', pieWedgePath(share));
    wedge.setAttribute('fill', color);
    if (isMedium) {
      wedge.setAttribute('fill-opacity', '0.80');
    }
    wedge.setAttribute('stroke', 'none');
    svg.appendChild(wedge);
  }

  return svg;
}

export function filledSegmentCount(score: number, total = 10): number {
  const clamped = Math.max(0, Math.min(100, score));
  const raw = total === 10 ? clamped / 10 : (clamped / 100) * total;
  return Math.max(0, Math.min(total, Math.round(raw)));
}

function normalizeSubScoreEntry(
  raw: SubScoreValue | undefined,
): {
  value: number;
  confidence: ConfidenceLevel;
  n_resolved?: number;
  interval_80?: Interval80 | null;
} | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return {
      value: raw,
      confidence: 'high',
      interval_80: null,
    };
  }
  if (raw && typeof raw === 'object' && typeof raw.score === 'number' && Number.isFinite(raw.score)) {
    const interval =
      Array.isArray(raw.interval_80) &&
      raw.interval_80.length === 2 &&
      typeof raw.interval_80[0] === 'number' &&
      Number.isFinite(raw.interval_80[0]) &&
      typeof raw.interval_80[1] === 'number' &&
      Number.isFinite(raw.interval_80[1])
        ? ([raw.interval_80[0], raw.interval_80[1]] as Interval80)
        : null;
    return {
      value: raw.score,
      confidence: normalizeConfidence(raw.confidence),
      n_resolved:
        typeof raw.n_resolved === 'number' && Number.isFinite(raw.n_resolved)
          ? raw.n_resolved
          : undefined,
      interval_80: interval,
    };
  }
  return null;
}

export function orderedSubScores(
  subScores: SubScores | undefined,
  options?: { excludeLowConfidence?: boolean },
): OrderedSubScore[] {
  if (!subScores || typeof subScores !== 'object') return [];
  const excludeLow = options?.excludeLowConfidence ?? false;
  const items: OrderedSubScore[] = [];
  for (const entry of SUB_SCORE_ORDER) {
    const normalized = normalizeSubScoreEntry(subScores[entry.key]);
    if (!normalized) continue;
    if (excludeLow && normalized.confidence === 'low') continue;
    items.push({
      key: entry.key,
      label: entry.label,
      value: normalized.value,
      confidence: normalized.confidence,
      n_resolved: normalized.n_resolved,
      interval_80: normalized.interval_80,
    });
  }
  return items;
}

export function formatScore(score: number): string {
  return String(Math.round(score));
}

export function formatClaimCount(count: number): string {
  const safe = Math.max(0, Math.round(count));
  return `${safe} ${safe === 1 ? 'claim' : 'claims'}`;
}

export function shortenText(raw: string, maxChars = 165): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  const sliced = clean.slice(0, maxChars - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > maxChars * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[,;:\-\s]+$/, '')}...`;
}

export function formatClaimSource(claim: Claim): string {
  const yearMatch = claim.said_on?.match(/\d{4}/);
  const year = yearMatch ? yearMatch[0] : '';
  let host = '';
  if (claim.source_url) {
    try {
      host = new URL(claim.source_url).hostname.replace(/^www\./, '');
    } catch {
      host = '';
    }
  }
  if (host && year) return `${host}, ${year}`;
  if (host) return host;
  if (year) return year;
  return '';
}

function luminanceFromRgbString(bg: string): number | null {
  const match = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (!match) return null;
  const alpha = match[4] !== undefined ? parseFloat(match[4]) : 1;
  if (alpha < 0.05) return null;
  const r = Number(match[1]);
  const g = Number(match[2]);
  const b = Number(match[3]);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

export function detectHostSurface(): SurfaceTheme {
  try {
    // Check explicit Bluesky / LinkedIn theme classes first if present.
    const rootClasses = `${document.documentElement?.className ?? ''} ${document.body?.className ?? ''}`;
    if (/\btheme--(?:dark|dim)\b/.test(rootClasses)) return 'dark';
    if (/\btheme--light\b/.test(rootClasses)) return 'light';

    const candidates: Array<Element | null> = [
      document.body,
      document.documentElement,
      document.getElementById('react-root'),
      document.querySelector('main'),
    ];
    for (const el of candidates) {
      if (!el) continue;
      const bg = window.getComputedStyle(el).backgroundColor;
      const lum = luminanceFromRgbString(bg);
      if (lum !== null) {
        return lum < 0.5 ? 'dark' : 'light';
      }
    }
  } catch {
    // Fallback below.
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
