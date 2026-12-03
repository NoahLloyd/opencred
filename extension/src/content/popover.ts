import {
  createStageMarkSvg,
  filledSegmentCount,
  formatClaimCount,
  formatScore,
  normalizeConfidence,
  orderedSubScores,
  scoreColor,
  type SurfaceTheme,
} from '../lib/score';
import type { Subject } from '../lib/types';

const SVG_NS = 'http://www.w3.org/2000/svg';
const POPOVER_WIDTH = 272;
const VIEWPORT_MARGIN = 12;
const TRIGGER_GAP = 6;
const BRIDGE_OVERLAP = 8;
const ENTER_DELAY_MS = 120;
const LEAVE_DELAY_MS = 160;

function createChevronSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'oc-chevron');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M6 2.5L9.5 6L6 9.5');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.5');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(path);

  return svg;
}

const POPOVER_STYLES = `
:host {
  all: initial;
  position: fixed;
  top: 0;
  left: 0;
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

.oc-popover {
  position: fixed;
  width: ${POPOVER_WIDTH}px;
  pointer-events: none;
  opacity: 0;
  transform: translateY(3px);
  transition: opacity 120ms cubic-bezier(0.16, 1, 0.3, 1), transform 120ms cubic-bezier(0.16, 1, 0.3, 1);
}

.oc-popover[data-placement="top"] {
  transform: translateY(-3px);
}

.oc-popover[data-open="true"] {
  opacity: 1;
  transform: translateY(0);
}

.oc-bridge {
  position: absolute;
  left: 0;
  right: 0;
  height: ${TRIGGER_GAP + BRIDGE_OVERLAP}px;
  top: -${TRIGGER_GAP + BRIDGE_OVERLAP}px;
  background: transparent;
  pointer-events: auto;
}

.oc-popover[data-placement="top"] .oc-bridge {
  top: auto;
  bottom: -${TRIGGER_GAP + BRIDGE_OVERLAP}px;
}

.oc-card {
  position: relative;
  width: 100%;
  border-radius: 10px;
  overflow: hidden;
  pointer-events: auto;
  user-select: text;
  background: var(--oc-bg);
  border: none;
  box-shadow: var(--oc-shadow);
  color: var(--oc-ink-primary);
}

.oc-card[data-theme="dark"] {
  --oc-bg: #111215;
  --oc-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.08),
    0 0 0 1px rgba(255, 255, 255, 0.09),
    0 20px 50px -12px rgba(0, 0, 0, 0.85),
    0 4px 12px rgba(0, 0, 0, 0.40);
  --oc-ink-primary: #F7F8F8;
  --oc-ink-body: #DCDCE4;
  --oc-ink-secondary: #9BA1A6;
  --oc-ink-footer: #C8CCD4;
  --oc-ink-muted: #7C828D;
  --oc-track: rgba(255, 255, 255, 0.11);
  --oc-range-span: rgba(255, 255, 255, 0.28);
  --oc-divider: rgba(255, 255, 255, 0.075);
  --oc-hover-bg: rgba(255, 255, 255, 0.05);
  --oc-focus-ring: rgba(255, 255, 255, 0.34);
}

.oc-card[data-theme="light"] {
  --oc-bg: #FFFFFF;
  --oc-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.08),
    0 2px 6px rgba(0, 0, 0, 0.05),
    0 10px 24px rgba(0, 0, 0, 0.08);
  --oc-ink-primary: #18181B;
  --oc-ink-body: #27272A;
  --oc-ink-secondary: #52525B;
  --oc-ink-footer: #3F3F46;
  --oc-ink-muted: #71717A;
  --oc-track: rgba(0, 0, 0, 0.12);
  --oc-range-span: rgba(0, 0, 0, 0.24);
  --oc-divider: rgba(0, 0, 0, 0.075);
  --oc-hover-bg: rgba(0, 0, 0, 0.04);
  --oc-focus-ring: rgba(24, 24, 27, 0.32);
}

.oc-header-wrap {
  padding: 14px 16px 0;
}

.oc-header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.oc-name {
  min-width: 0;
  flex: 1;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.015em;
  color: var(--oc-ink-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.oc-score-inline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.oc-score-value {
  font-size: 15px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: var(--oc-ink-primary);
}

.oc-meta-row {
  margin-top: 3px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 11.5px;
  font-weight: 400;
  line-height: 1.3;
  color: var(--oc-ink-muted);
}

.oc-meta-claims {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.oc-meta-conf {
  flex-shrink: 0;
  white-space: nowrap;
}

.oc-body {
  padding: 14px 16px 14px;
}

.oc-range {
  margin-bottom: 0;
}

.oc-range--with-bars {
  padding-bottom: 12px;
  margin-bottom: 12px;
  border-bottom: 1px solid var(--oc-divider);
}

.oc-range-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  line-height: 1.25;
  font-variant-numeric: tabular-nums;
}

.oc-range-label {
  font-weight: 400;
  color: var(--oc-ink-secondary);
}

.oc-range-val {
  font-weight: 500;
  color: var(--oc-ink-primary);
}

.oc-range-track {
  position: relative;
  margin-top: 8px;
  height: 4px;
  border-radius: 999px;
  background: var(--oc-track);
}

.oc-range-span {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 999px;
  background: var(--oc-range-span);
}

.oc-range-point {
  position: absolute;
  top: 50%;
  width: 2px;
  height: 8px;
  border-radius: 999px;
  transform: translate(-50%, -50%);
  background: var(--oc-ink-primary);
  box-shadow: 0 0 0 1px var(--oc-bg);
}

.oc-bars {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.oc-bar-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.oc-bar-label {
  font-size: 12px;
  font-weight: 400;
  line-height: 1.2;
  color: var(--oc-ink-secondary);
  white-space: nowrap;
}

.oc-bar-right {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.oc-segments {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.oc-segment {
  width: 3px;
  height: 11px;
  border-radius: 999px;
  background: var(--oc-track);
}

.oc-bar-val {
  width: 28px;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.2;
  color: var(--oc-ink-primary);
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.oc-footer-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 10px 16px;
  border-top: 1px solid var(--oc-divider);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.2;
  color: var(--oc-ink-footer);
  text-decoration: none;
  transition: background-color 120ms ease, color 120ms ease;
}

.oc-footer-link:hover,
.oc-footer-link:focus-visible {
  background: var(--oc-hover-bg);
  color: var(--oc-ink-primary);
  outline: none;
}

.oc-footer-link:focus-visible {
  box-shadow: inset 0 0 0 2px var(--oc-focus-ring);
}

.oc-chevron {
  width: 12px;
  height: 12px;
  flex-shrink: 0;
  opacity: 0.75;
  transition: transform 120ms ease, opacity 120ms ease;
}

.oc-footer-link:hover .oc-chevron,
.oc-footer-link:focus-visible .oc-chevron {
  opacity: 1;
  transform: translateX(1.5px);
}
`;

function populateCard(card: HTMLDivElement, subject: Subject, surface: SurfaceTheme): void {
  card.replaceChildren();
  card.setAttribute('data-theme', surface);
  card.setAttribute('aria-label', `${subject.name} opencred record`);

  const confidence = normalizeConfidence(subject.confidence);
  const subs = orderedSubScores(subject.sub_scores, { excludeLowConfidence: true });
  // When only one sub-score exists and equals the headline score, qualify the claim count instead of repeating the same row.
  const singleSub = subs.length === 1 ? subs[0] : undefined;
  const redundantSingleSub =
    singleSub && Math.abs(singleSub.value - subject.score) < 0.5 ? singleSub : null;
  const visibleSubs = redundantSingleSub ? [] : subs;

  // Header section: clean name + score lockup on row 1, full-width claims/confidence subline on row 2.
  const headerWrap = document.createElement('div');
  headerWrap.className = 'oc-header-wrap';

  const headerRow = document.createElement('div');
  headerRow.className = 'oc-header-row';

  const nameEl = document.createElement('div');
  nameEl.className = 'oc-name';
  nameEl.textContent = subject.name;

  const scoreInline = document.createElement('div');
  scoreInline.className = 'oc-score-inline';
  scoreInline.appendChild(createStageMarkSvg(subject.score, 15, surface, confidence));

  const scoreVal = document.createElement('span');
  scoreVal.className = 'oc-score-value';
  scoreVal.textContent = formatScore(subject.score);
  scoreInline.appendChild(scoreVal);

  headerRow.appendChild(nameEl);
  headerRow.appendChild(scoreInline);
  headerWrap.appendChild(headerRow);

  const hasClaims = typeof subject.n_resolved === 'number' && Number.isFinite(subject.n_resolved);
  if (hasClaims || confidence !== 'high') {
    const metaRow = document.createElement('div');
    metaRow.className = 'oc-meta-row';

    if (hasClaims) {
      const claimsEl = document.createElement('span');
      claimsEl.className = 'oc-meta-claims';
      if (redundantSingleSub) {
        const safe = Math.max(0, Math.round(subject.n_resolved));
        claimsEl.textContent = `${safe} ${redundantSingleSub.label.toLowerCase()} ${safe === 1 ? 'claim' : 'claims'}`;
      } else {
        claimsEl.textContent = formatClaimCount(subject.n_resolved);
      }
      metaRow.appendChild(claimsEl);
    }

    if (confidence === 'medium' || confidence === 'low') {
      const confEl = document.createElement('span');
      confEl.className = 'oc-meta-conf';
      confEl.textContent = confidence === 'medium' ? 'Medium confidence' : 'Low confidence';
      metaRow.appendChild(confEl);
    }

    headerWrap.appendChild(metaRow);
  }

  card.appendChild(headerWrap);

  const hasInterval =
    confidence === 'medium' &&
    Array.isArray(subject.interval_80) &&
    subject.interval_80.length === 2 &&
    Number.isFinite(subject.interval_80[0]) &&
    Number.isFinite(subject.interval_80[1]);

  if (hasInterval || visibleSubs.length > 0) {
    const body = document.createElement('div');
    body.className = 'oc-body';

    if (hasInterval && subject.interval_80) {
      const low = Math.max(0, Math.min(100, subject.interval_80[0]));
      const high = Math.max(low, Math.min(100, subject.interval_80[1]));
      const point = Math.max(0, Math.min(100, subject.score));

      const rangeWrap = document.createElement('div');
      rangeWrap.className = visibleSubs.length > 0 ? 'oc-range oc-range--with-bars' : 'oc-range';

      const rangeHead = document.createElement('div');
      rangeHead.className = 'oc-range-head';

      const rangeLabel = document.createElement('span');
      rangeLabel.className = 'oc-range-label';
      rangeLabel.textContent = '80% range';

      const rangeVal = document.createElement('span');
      rangeVal.className = 'oc-range-val';
      rangeVal.textContent = `${Math.round(low)} to ${Math.round(high)}`;

      rangeHead.appendChild(rangeLabel);
      rangeHead.appendChild(rangeVal);
      rangeWrap.appendChild(rangeHead);

      const rangeTrack = document.createElement('div');
      rangeTrack.className = 'oc-range-track';

      const rangeSpan = document.createElement('div');
      rangeSpan.className = 'oc-range-span';
      rangeSpan.style.left = `${low}%`;
      rangeSpan.style.width = `${Math.max(4, high - low)}%`;
      rangeTrack.appendChild(rangeSpan);

      const rangePoint = document.createElement('div');
      rangePoint.className = 'oc-range-point';
      rangePoint.style.left = `${point}%`;
      rangeTrack.appendChild(rangePoint);

      rangeWrap.appendChild(rangeTrack);
      body.appendChild(rangeWrap);
    }

    if (visibleSubs.length > 0) {
      const bars = document.createElement('div');
      bars.className = 'oc-bars';

      for (const item of visibleSubs) {
        const row = document.createElement('div');
        row.className = 'oc-bar-row';

        const label = document.createElement('span');
        label.className = 'oc-bar-label';
        label.textContent = item.label;

        const right = document.createElement('div');
        right.className = 'oc-bar-right';

        const segments = document.createElement('div');
        segments.className = 'oc-segments';
        segments.setAttribute('aria-hidden', 'true');

        const clamped = Math.max(0, Math.min(100, item.value));
        const filled = filledSegmentCount(clamped, 10);
        const barColor = scoreColor(clamped, surface);
        const fillOpacity = item.confidence === 'medium' ? '0.86' : '1';

        for (let idx = 0; idx < 10; idx += 1) {
          const seg = document.createElement('span');
          seg.className = 'oc-segment';
          if (idx < filled) {
            seg.style.backgroundColor = barColor;
            seg.style.opacity = fillOpacity;
          }
          segments.appendChild(seg);
        }

        const val = document.createElement('span');
        val.className = 'oc-bar-val';
        val.textContent = formatScore(item.value);

        right.appendChild(segments);
        right.appendChild(val);

        row.appendChild(label);
        row.appendChild(right);
        bars.appendChild(row);
      }

      body.appendChild(bars);
    }

    card.appendChild(body);
  } else {
    headerWrap.style.paddingBottom = '14px';
  }

  const recordLink = document.createElement('a');
  recordLink.className = 'oc-footer-link';
  recordLink.href = `https://opencred.ai/${encodeURIComponent(subject.slug)}`;
  recordLink.target = '_blank';
  recordLink.rel = 'noopener noreferrer';

  const recordLabel = document.createElement('span');
  recordLabel.textContent = 'View record';
  recordLink.appendChild(recordLabel);
  recordLink.appendChild(createChevronSvg());

  card.appendChild(recordLink);
}

export class PopoverController {
  private host: HTMLDivElement | null = null;
  private shadow: ShadowRoot | null = null;
  private popover: HTMLDivElement | null = null;
  private card: HTMLDivElement | null = null;
  private activeTrigger: HTMLElement | null = null;
  private activeSubject: Subject | null = null;
  private activeSurface: SurfaceTheme = 'dark';
  private pinned = false;
  private hoveringPopover = false;
  private hoveringTrigger = false;
  private enterTimer: number | null = null;
  private leaveTimer: number | null = null;
  private listenersBound = false;

  public isOwnNode(node: Node | null): boolean {
    if (!node || !this.host) return false;
    return node === this.host || this.host.contains(node);
  }

  public setSurface(surface: SurfaceTheme): void {
    this.activeSurface = surface;
    if (this.card && this.activeSubject && this.popover?.style.display !== 'none') {
      populateCard(this.card, this.activeSubject, surface);
    }
  }

  private ensureMounted(): HTMLDivElement {
    if (this.host && this.host.isConnected && this.popover && this.card) {
      return this.card;
    }

    if (this.host) {
      this.host.remove();
    }

    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = POPOVER_STYLES;
    shadow.appendChild(style);

    const popover = document.createElement('div');
    popover.className = 'oc-popover';
    popover.style.display = 'none';

    const bridge = document.createElement('div');
    bridge.className = 'oc-bridge';
    popover.appendChild(bridge);

    const card = document.createElement('div');
    card.className = 'oc-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'opencred record');
    popover.appendChild(card);

    const onEnter = () => {
      this.hoveringPopover = true;
      this.clearLeaveTimer();
    };
    const onLeave = (event: MouseEvent) => {
      const nextTarget = event.relatedTarget as Node | null;
      if (nextTarget && (popover.contains(nextTarget) || nextTarget === this.activeTrigger)) {
        return;
      }
      this.hoveringPopover = false;
      if (!this.pinned && !this.hoveringTrigger && !this.containsFocus()) {
        this.scheduleHide();
      }
    };

    bridge.addEventListener('mouseenter', onEnter);
    bridge.addEventListener('mouseleave', onLeave);
    card.addEventListener('mouseenter', onEnter);
    card.addEventListener('mouseleave', onLeave);

    card.addEventListener('focusin', () => {
      this.clearLeaveTimer();
    });

    card.addEventListener('focusout', () => {
      if (this.pinned) return;
      window.requestAnimationFrame(() => {
        if (
          !this.pinned &&
          !this.hoveringPopover &&
          !this.hoveringTrigger &&
          !this.containsFocus() &&
          !this.isTriggerFocused()
        ) {
          this.hideImmediate();
        }
      });
    });

    card.addEventListener('keydown', (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        const trigger = this.activeTrigger;
        this.hideImmediate();
        trigger?.focus();
        return;
      }

      if (event.key === 'Tab') {
        const focusables = this.getFocusableElements();
        if (focusables.length === 0) return;
        const current = this.shadow?.activeElement as HTMLElement | null;
        if (event.shiftKey && current === focusables[0]) {
          event.preventDefault();
          this.activeTrigger?.focus();
        } else if (!event.shiftKey && current === focusables[focusables.length - 1]) {
          this.hideImmediate();
        }
      }
    });

    shadow.appendChild(popover);
    (document.body || document.documentElement).appendChild(host);

    this.host = host;
    this.shadow = shadow;
    this.popover = popover;
    this.card = card;
    this.bindGlobalListeners();
    return card;
  }

  private getFocusableElements(): HTMLElement[] {
    if (!this.card) return [];
    return Array.from(
      this.card.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
  }

  private containsFocus(): boolean {
    if (!this.shadow || !this.card) return false;
    if (this.shadow.activeElement !== null) return true;
    if (this.card.matches(':focus-within')) return true;
    if (this.host && document.activeElement === this.host) return true;
    return false;
  }

  private isTriggerFocused(): boolean {
    return Boolean(this.activeTrigger && document.activeElement === this.activeTrigger);
  }

  private bindGlobalListeners(): void {
    if (this.listenersBound) return;
    this.listenersBound = true;

    document.addEventListener('keydown', this.handleKeyDown, true);
    document.addEventListener('pointerdown', this.handleOutsidePointerDown, true);
    window.addEventListener('scroll', this.handleViewportChange, true);
    window.addEventListener('resize', this.handleViewportChange, true);
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && this.activeTrigger) {
      const shouldRestoreFocus = this.containsFocus();
      const trigger = this.activeTrigger;
      this.hideImmediate();
      if (shouldRestoreFocus) {
        trigger.focus();
      }
    }
  };

  private handleOutsidePointerDown = (event: PointerEvent): void => {
    if (!this.activeTrigger) return;
    const path = event.composedPath();
    if (this.host && (event.target === this.host || path.includes(this.host))) return;
    if (event.target === this.activeTrigger || path.includes(this.activeTrigger)) return;
    this.hideImmediate();
  };

  private handleViewportChange = (): void => {
    if (!this.activeTrigger || !this.popover || this.popover.style.display === 'none') return;
    if (!this.activeTrigger.isConnected) {
      this.hideImmediate();
      return;
    }
    const rect = this.activeTrigger.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight || rect.width === 0) {
      this.hideImmediate();
      return;
    }
    this.positionPopover(rect);
  };

  private clearEnterTimer(): void {
    if (this.enterTimer !== null) {
      window.clearTimeout(this.enterTimer);
      this.enterTimer = null;
    }
  }

  private clearLeaveTimer(): void {
    if (this.leaveTimer !== null) {
      window.clearTimeout(this.leaveTimer);
      this.leaveTimer = null;
    }
  }

  public onTriggerEnter(trigger: HTMLElement, subject: Subject, surface: SurfaceTheme): void {
    this.hoveringTrigger = true;
    this.clearLeaveTimer();
    if (this.pinned) return;

    this.clearEnterTimer();
    if (this.activeTrigger === trigger && this.popover?.style.display !== 'none') {
      return;
    }

    this.enterTimer = window.setTimeout(() => {
      this.enterTimer = null;
      this.show(trigger, subject, surface, false);
    }, ENTER_DELAY_MS);
  }

  public onTriggerLeave(trigger: HTMLElement): void {
    this.hoveringTrigger = false;
    this.clearEnterTimer();
    if (this.pinned) return;
    if (this.activeTrigger !== trigger) return;
    this.scheduleHide();
  }

  public onTriggerFocus(trigger: HTMLElement, subject: Subject, surface: SurfaceTheme): void {
    this.clearLeaveTimer();
    this.clearEnterTimer();
    if (!this.pinned || this.activeTrigger !== trigger) {
      this.show(trigger, subject, surface, false);
    }
  }

  public onTriggerBlur(trigger: HTMLElement): void {
    if (this.pinned) return;
    if (this.activeTrigger !== trigger) return;
    window.requestAnimationFrame(() => {
      if (
        !this.pinned &&
        !this.hoveringPopover &&
        !this.hoveringTrigger &&
        !this.containsFocus() &&
        !this.isTriggerFocused()
      ) {
        this.scheduleHide();
      }
    });
  }

  public onTriggerKeyDown(trigger: HTMLElement, event: KeyboardEvent): void {
    if (event.key === 'Tab' && !event.shiftKey) {
      if (this.activeTrigger === trigger && this.popover?.style.display !== 'none') {
        const focusables = this.getFocusableElements();
        const first = focusables[0];
        if (first) {
          event.preventDefault();
          this.clearLeaveTimer();
          first.focus();
        }
      }
    }
  }

  public onTriggerClick(trigger: HTMLElement, subject: Subject, surface: SurfaceTheme): void {
    this.clearEnterTimer();
    this.clearLeaveTimer();
    if (this.pinned && this.activeTrigger === trigger) {
      this.hideImmediate();
      return;
    }
    this.show(trigger, subject, surface, true);
  }

  private scheduleHide(): void {
    this.clearLeaveTimer();
    this.leaveTimer = window.setTimeout(() => {
      this.leaveTimer = null;
      if (
        !this.pinned &&
        !this.hoveringPopover &&
        !this.hoveringTrigger &&
        !this.containsFocus() &&
        !this.isTriggerFocused()
      ) {
        this.hideImmediate();
      }
    }, LEAVE_DELAY_MS);
  }

  private show(trigger: HTMLElement, subject: Subject, surface: SurfaceTheme, pin: boolean): void {
    const card = this.ensureMounted();
    if (!this.popover) return;

    this.activeTrigger = trigger;
    this.activeSubject = subject;
    this.activeSurface = surface;
    this.pinned = pin;

    populateCard(card, subject, surface);

    this.popover.removeAttribute('data-open');
    this.popover.style.display = 'block';
    this.popover.style.visibility = 'hidden';

    const rect = trigger.getBoundingClientRect();
    this.positionPopover(rect);

    this.popover.style.visibility = 'visible';
    window.requestAnimationFrame(() => {
      if (this.activeTrigger === trigger && this.popover) {
        this.popover.setAttribute('data-open', 'true');
      }
    });
  }

  private positionPopover(triggerRect: DOMRect): void {
    if (!this.popover || !this.card) return;
    const cardWidth = this.card.offsetWidth || POPOVER_WIDTH;
    const cardHeight = this.card.offsetHeight || 168;

    let left = triggerRect.left - 16;
    const maxLeft = window.innerWidth - cardWidth - VIEWPORT_MARGIN;
    left = Math.max(VIEWPORT_MARGIN, Math.min(left, maxLeft));

    const spaceBelow = window.innerHeight - triggerRect.bottom - TRIGGER_GAP - VIEWPORT_MARGIN;
    const spaceAbove = triggerRect.top - TRIGGER_GAP - VIEWPORT_MARGIN;

    let top: number;
    let placement: 'bottom' | 'top' = 'bottom';

    if (spaceBelow >= cardHeight || spaceBelow >= spaceAbove) {
      top = triggerRect.bottom + TRIGGER_GAP;
      placement = 'bottom';
    } else {
      top = triggerRect.top - TRIGGER_GAP - cardHeight;
      placement = 'top';
    }

    top = Math.max(VIEWPORT_MARGIN, Math.min(top, window.innerHeight - cardHeight - VIEWPORT_MARGIN));

    this.popover.style.left = `${Math.round(left)}px`;
    this.popover.style.top = `${Math.round(top)}px`;
    this.popover.setAttribute('data-placement', placement);
  }

  public hideImmediate(): void {
    this.clearEnterTimer();
    this.clearLeaveTimer();
    this.pinned = false;
    this.hoveringPopover = false;
    this.hoveringTrigger = false;
    this.activeTrigger = null;
    this.activeSubject = null;
    if (this.popover) {
      this.popover.removeAttribute('data-open');
      this.popover.style.display = 'none';
    }
  }

  public destroy(): void {
    this.hideImmediate();
    if (this.host) {
      this.host.remove();
      this.host = null;
      this.shadow = null;
      this.popover = null;
      this.card = null;
    }
    if (this.listenersBound) {
      document.removeEventListener('keydown', this.handleKeyDown, true);
      document.removeEventListener('pointerdown', this.handleOutsidePointerDown, true);
      window.removeEventListener('scroll', this.handleViewportChange, true);
      window.removeEventListener('resize', this.handleViewportChange, true);
      this.listenersBound = false;
    }
  }
}
