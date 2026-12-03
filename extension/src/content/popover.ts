import {
  createStageMarkSvg,
  formatClaimCount,
  formatClaimSource,
  formatScore,
  orderedSubScores,
  outcomeMeta,
  scoreColor,
  shortenText,
  type SurfaceTheme,
} from '../lib/score';
import type { Subject } from '../lib/types';

const SVG_NS = 'http://www.w3.org/2000/svg';
const POPOVER_WIDTH = 312;
const VIEWPORT_MARGIN = 12;
const TRIGGER_GAP = 8;
const BRIDGE_OVERLAP = 8;
const ENTER_DELAY_MS = 120;
const LEAVE_DELAY_MS = 160;

function safeHref(url: string | undefined): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    // Invalid URL.
  }
  return '';
}

function createChevronSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'oc-chevron');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M4.5 2.5L8 6L4.5 9.5');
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
  font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", system-ui, sans-serif;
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
  border: 1px solid var(--oc-border);
  box-shadow: var(--oc-shadow);
  color: var(--oc-ink-primary);
}

.oc-card[data-theme="dark"] {
  --oc-bg: #111215;
  --oc-border: rgba(255, 255, 255, 0.10);
  --oc-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.06),
    0 16px 40px rgba(0, 0, 0, 0.56),
    0 4px 14px rgba(0, 0, 0, 0.36);
  --oc-ink-primary: #F4F4F6;
  --oc-ink-body: #DCDCE4;
  --oc-ink-secondary: #A1A1AF;
  --oc-ink-muted: #858594;
  --oc-track: rgba(255, 255, 255, 0.085);
  --oc-divider: rgba(255, 255, 255, 0.075);
  --oc-hover-bg: rgba(255, 255, 255, 0.05);
  --oc-focus-ring: rgba(255, 255, 255, 0.34);
}

.oc-card[data-theme="light"] {
  --oc-bg: #FFFFFF;
  --oc-border: rgba(15, 23, 42, 0.10);
  --oc-shadow:
    0 12px 32px rgba(15, 23, 42, 0.12),
    0 2px 6px rgba(15, 23, 42, 0.06);
  --oc-ink-primary: #0F172A;
  --oc-ink-body: #1E293B;
  --oc-ink-secondary: #475569;
  --oc-ink-muted: #64748B;
  --oc-track: rgba(15, 23, 42, 0.08);
  --oc-divider: rgba(15, 23, 42, 0.08);
  --oc-hover-bg: rgba(15, 23, 42, 0.04);
  --oc-focus-ring: rgba(15, 23, 42, 0.32);
}

.oc-top {
  padding: 14px 16px 14px;
}

.oc-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
}

.oc-identity {
  min-width: 0;
  flex: 1;
}

.oc-name {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.015em;
  color: var(--oc-ink-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.oc-role {
  margin-top: 2px;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.35;
  color: var(--oc-ink-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.oc-score-col {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  flex-shrink: 0;
}

.oc-score-inline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.oc-score-value {
  font-size: 19px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.025em;
  font-variant-numeric: tabular-nums;
  color: var(--oc-ink-primary);
}

.oc-claims-count {
  margin-top: 4px;
  font-size: 11px;
  font-weight: 450;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
  color: var(--oc-ink-muted);
}

.oc-bars {
  margin-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.oc-bar-row {
  display: grid;
  grid-template-columns: 74px 1fr 34px;
  align-items: center;
  gap: 10px;
}

.oc-bar-label {
  font-size: 12px;
  font-weight: 450;
  line-height: 1.2;
  color: var(--oc-ink-secondary);
}

.oc-bar-track {
  height: 4px;
  border-radius: 999px;
  background: var(--oc-track);
  overflow: hidden;
}

.oc-bar-fill {
  height: 100%;
  border-radius: 999px;
}

.oc-bar-val {
  font-size: 12px;
  font-weight: 500;
  line-height: 1.2;
  color: var(--oc-ink-primary);
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.oc-bottom {
  border-top: 1px solid var(--oc-divider);
  padding: 12px 16px 10px;
}

.oc-claim {
  margin-bottom: 10px;
}

.oc-proposition {
  margin: 0;
  font-size: 12.5px;
  font-weight: 400;
  line-height: 1.45;
  color: var(--oc-ink-body);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.oc-claim-meta {
  margin-top: 7px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.oc-claim-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1.2;
  flex-shrink: 0;
}

.oc-claim-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  flex-shrink: 0;
}

.oc-claim-source {
  font-size: 11.5px;
  font-weight: 400;
  line-height: 1.2;
  color: var(--oc-ink-muted);
  text-decoration: none;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  border-radius: 3px;
  transition: color 120ms ease;
}

a.oc-claim-source:hover,
a.oc-claim-source:focus-visible {
  color: var(--oc-ink-primary);
  outline: none;
}

a.oc-claim-source:focus-visible {
  box-shadow: 0 0 0 2px var(--oc-focus-ring);
}

.oc-footer-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 0 -8px;
  padding: 6px 8px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.2;
  color: var(--oc-ink-secondary);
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
  box-shadow: 0 0 0 2px var(--oc-focus-ring);
}

.oc-chevron {
  width: 12px;
  height: 12px;
  flex-shrink: 0;
  opacity: 0.72;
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

  // Top section: identity on left, score + claims count on right, sub-score bars beneath.
  const top = document.createElement('div');
  top.className = 'oc-top';

  const header = document.createElement('div');
  header.className = 'oc-header';

  const identity = document.createElement('div');
  identity.className = 'oc-identity';

  const nameEl = document.createElement('div');
  nameEl.className = 'oc-name';
  nameEl.textContent = subject.name;
  identity.appendChild(nameEl);

  if (subject.role) {
    const roleEl = document.createElement('div');
    roleEl.className = 'oc-role';
    roleEl.textContent = subject.role;
    identity.appendChild(roleEl);
  }

  const scoreCol = document.createElement('div');
  scoreCol.className = 'oc-score-col';

  const scoreInline = document.createElement('div');
  scoreInline.className = 'oc-score-inline';
  scoreInline.appendChild(createStageMarkSvg(subject.score, 15, surface));

  const scoreVal = document.createElement('span');
  scoreVal.className = 'oc-score-value';
  scoreVal.textContent = formatScore(subject.score);
  scoreInline.appendChild(scoreVal);
  scoreCol.appendChild(scoreInline);

  if (typeof subject.n_resolved === 'number' && Number.isFinite(subject.n_resolved)) {
    const countEl = document.createElement('div');
    countEl.className = 'oc-claims-count';
    countEl.textContent = formatClaimCount(subject.n_resolved);
    scoreCol.appendChild(countEl);
  }

  header.appendChild(identity);
  header.appendChild(scoreCol);
  top.appendChild(header);

  const subs = orderedSubScores(subject.sub_scores);
  if (subs.length > 0) {
    const bars = document.createElement('div');
    bars.className = 'oc-bars';

    for (const item of subs) {
      const row = document.createElement('div');
      row.className = 'oc-bar-row';

      const label = document.createElement('span');
      label.className = 'oc-bar-label';
      label.textContent = item.label;

      const track = document.createElement('div');
      track.className = 'oc-bar-track';

      const fill = document.createElement('div');
      fill.className = 'oc-bar-fill';
      const pct = Math.max(0, Math.min(100, item.value));
      fill.style.width = `${pct}%`;
      fill.style.backgroundColor = scoreColor(item.value, surface);
      track.appendChild(fill);

      const val = document.createElement('span');
      val.className = 'oc-bar-val';
      val.textContent = formatScore(item.value);

      row.appendChild(label);
      row.appendChild(track);
      row.appendChild(val);
      bars.appendChild(row);
    }

    top.appendChild(bars);
  }

  card.appendChild(top);

  // Single quiet hairline separating top block from featured claim + View record footer.
  const bottom = document.createElement('div');
  bottom.className = 'oc-bottom';

  const claim = subject.claims?.[0];
  const claimBodyText = claim ? (claim.proposition?.trim() || claim.quote?.trim() || '') : '';
  if (claim && claimBodyText) {
    const claimWrap = document.createElement('div');
    claimWrap.className = 'oc-claim';

    const propositionEl = document.createElement('p');
    propositionEl.className = 'oc-proposition';
    propositionEl.textContent = shortenText(claimBodyText, 165);
    claimWrap.appendChild(propositionEl);

    const metaRow = document.createElement('div');
    metaRow.className = 'oc-claim-meta';

    const meta = outcomeMeta(claim.outcome, surface);
    const status = document.createElement('span');
    status.className = 'oc-claim-status';
    status.style.color = meta.textColor;

    const dot = document.createElement('span');
    dot.className = 'oc-claim-dot';
    dot.style.backgroundColor = meta.dotColor;
    status.appendChild(dot);
    status.appendChild(document.createTextNode(meta.label));
    metaRow.appendChild(status);

    const sourceText = formatClaimSource(claim);
    if (sourceText) {
      const href = safeHref(claim.source_url);
      if (href) {
        const sourceLink = document.createElement('a');
        sourceLink.className = 'oc-claim-source';
        sourceLink.href = href;
        sourceLink.target = '_blank';
        sourceLink.rel = 'noopener noreferrer';
        sourceLink.textContent = sourceText;
        metaRow.appendChild(sourceLink);
      } else {
        const sourceSpan = document.createElement('span');
        sourceSpan.className = 'oc-claim-source';
        sourceSpan.textContent = sourceText;
        metaRow.appendChild(sourceSpan);
      }
    }

    claimWrap.appendChild(metaRow);
    bottom.appendChild(claimWrap);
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

  bottom.appendChild(recordLink);
  card.appendChild(bottom);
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
    const cardHeight = this.card.offsetHeight || 220;

    let left = triggerRect.left - 14;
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
