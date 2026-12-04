import { formatIntegerScore } from '../lib/format';
import {
  createStageMarkSvg,
  formatClaimCount,
  orderedSubScores,
  scoreDisplay,
  scoreTextColor,
  type SurfaceTheme,
} from '../lib/score';
import { prefetchSubjectDetail } from '../lib/storage';
import type { SubScoreKey, Subject } from '../lib/types';
import type { DeepViewController } from './deep-view';

const SVG_NS = 'http://www.w3.org/2000/svg';
const INSPECTOR_WIDTH = 224;
const VIEWPORT_MARGIN = 12;
const INSPECTOR_GAP = 8;
const HOVER_ENTER_DELAY_MS = 75;
const HOVER_LEAVE_DELAY_MS = 160;
const HIDE_ANIMATION_MS = 120;

function createChevronSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'oc-chev');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('width', '12');
  svg.setAttribute('height', '12');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M4.5 2.5L8 6L4.5 9.5');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.45');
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
  z-index: 2147483646;
  pointer-events: none;
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, "Helvetica Neue", Arial, sans-serif;
  font-feature-settings: "cv02", "cv03", "cv04", "cv11";
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

*, *::before, *::after {
  box-sizing: border-box;
}

/* --- Hover V1: Floating Linear Inspector --- */
.oc-inspector-wrap {
  position: fixed;
  width: ${INSPECTOR_WIDTH}px;
  pointer-events: none;
  opacity: 0;
  transform: translate3d(0, 5px, 0) scale(0.982);
  transform-origin: bottom left;
  will-change: opacity, transform;
  transition:
    opacity 115ms cubic-bezier(0.32, 0.72, 0, 1),
    transform 115ms cubic-bezier(0.32, 0.72, 0, 1);
}

.oc-inspector-wrap[data-placement="bottom"] {
  transform: translate3d(0, -5px, 0) scale(0.982);
  transform-origin: top left;
}

.oc-inspector-wrap[data-open="true"] {
  opacity: 1;
  transform: translate3d(0, 0, 0) scale(1);
  transition:
    opacity 150ms cubic-bezier(0.16, 1, 0.3, 1),
    transform 170ms cubic-bezier(0.16, 1, 0.3, 1);
}

/* Invisible hover bridge between the ring and the inspector so moving upward never drops hover. */
.oc-inspector-wrap::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  height: ${INSPECTOR_GAP + 6}px;
  bottom: -${INSPECTOR_GAP + 6}px;
  pointer-events: auto;
}

.oc-inspector-wrap[data-placement="bottom"]::after {
  bottom: auto;
  top: -${INSPECTOR_GAP + 6}px;
}

.oc-inspector-wrap[data-open="false"]::after {
  pointer-events: none;
}

.oc-inspector {
  width: 100%;
  border-radius: 12px;
  overflow: hidden;
  pointer-events: auto;
  background: var(--oc-bg);
  border: 1px solid var(--oc-border);
  box-shadow: var(--oc-shadow);
  color: var(--oc-ink-1);
}

.oc-inspector-wrap[data-open="false"] .oc-inspector {
  pointer-events: none;
}

.oc-inspector[data-theme="light"] {
  --oc-bg: #FFFFFF;
  --oc-border: #E6E6E8;
  --oc-shadow: 0 1px 2px rgba(0, 0, 0, 0.04), 0 10px 28px rgba(0, 0, 0, 0.09);
  --oc-ink-1: #1C1C1C;
  --oc-ink-2: #4A4A4A;
  --oc-ink-3: #6B6B6B;
  --oc-ink-4: #8A8A8A;
  --oc-hairline: #EFEFEF;
  --oc-hover: #F5F5F6;
  --oc-track: #EAEAEA;
  --oc-span: #B8B8BE;
  --oc-focus: rgba(28, 28, 28, 0.28);
}

.oc-inspector[data-theme="dark"] {
  --oc-bg: #161618;
  --oc-border: rgba(255, 255, 255, 0.10);
  --oc-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.07), 0 16px 40px rgba(0, 0, 0, 0.72), 0 4px 12px rgba(0, 0, 0, 0.45);
  --oc-ink-1: #F2F2F2;
  --oc-ink-2: #D4D4D8;
  --oc-ink-3: #9A9AA3;
  --oc-ink-4: #8A8A93;
  --oc-hairline: rgba(255, 255, 255, 0.08);
  --oc-hover: rgba(255, 255, 255, 0.06);
  --oc-track: rgba(255, 255, 255, 0.12);
  --oc-span: rgba(255, 255, 255, 0.34);
  --oc-focus: rgba(255, 255, 255, 0.32);
}

.oc-insp-head {
  all: unset;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 7px;
  width: 100%;
  padding: 10px 12px;
  cursor: pointer;
  border-bottom: 1px solid var(--oc-hairline);
  transition: background-color 100ms ease;
}

/* Whose record this is. The mark sits beside a name on the page; the inspector repeats it so the
   reader can check the record belongs to the account they are looking at. */
.oc-insp-name {
  display: block;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.005em;
  color: var(--oc-ink-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.oc-insp-head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.oc-insp-words {
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1;
  color: var(--oc-ink-2);
}

.oc-insp-head:hover,
.oc-insp-head:focus-visible {
  background: var(--oc-hover);
  outline: none;
}

.oc-insp-head:focus-visible {
  box-shadow: inset 0 0 0 2px var(--oc-focus);
}

.oc-insp-head-left {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.oc-insp-score {
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.015em;
  font-variant-numeric: tabular-nums;
  color: var(--oc-ink-1);
}

.oc-insp-head-right {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--oc-ink-3);
  font-variant-numeric: tabular-nums;
}

.oc-chev {
  color: var(--oc-ink-4);
  transition: transform 110ms ease, color 110ms ease;
}

.oc-insp-head:hover .oc-chev {
  color: var(--oc-ink-1);
  transform: translateX(1.5px);
}

.oc-insp-body {
  padding: 5px;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.oc-insp-row {
  all: unset;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 5.5px 7px;
  border-radius: 7px;
  cursor: pointer;
  font-size: 12.5px;
  line-height: 1.25;
  transition: background-color 100ms ease;
}

.oc-insp-row:hover,
.oc-insp-row:focus-visible {
  background: var(--oc-hover);
  outline: none;
}

.oc-insp-row:focus-visible {
  box-shadow: inset 0 0 0 2px var(--oc-focus);
}

.oc-insp-label {
  color: var(--oc-ink-3);
  font-weight: 400;
}

.oc-insp-val {
  font-weight: 550;
  font-variant-numeric: tabular-nums;
  color: var(--oc-ink-1);
}

.oc-insp-range-btn {
  all: unset;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  padding: 7px 7px 8px;
  border-radius: 7px;
  cursor: pointer;
  transition: background-color 100ms ease;
}

.oc-insp-range-btn:hover,
.oc-insp-range-btn:focus-visible {
  background: var(--oc-hover);
  outline: none;
}

.oc-insp-range-btn:focus-visible {
  box-shadow: inset 0 0 0 2px var(--oc-focus);
}

.oc-insp-range-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.oc-insp-range-track {
  position: relative;
  height: 3px;
  border-radius: 999px;
  background: var(--oc-track);
}

.oc-insp-range-span {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 999px;
  background: var(--oc-span);
}

.oc-insp-range-point {
  position: absolute;
  top: 50%;
  width: 2px;
  height: 8px;
  border-radius: 999px;
  transform: translate(-50%, -50%);
  background: var(--oc-ink-1);
}

@media (prefers-reduced-motion: reduce) {
  .oc-inspector-wrap,
  .oc-inspector-wrap[data-open="true"] {
    transition: none;
    transform: none;
  }
}
`;

export class PopoverController {
  private host: HTMLDivElement | null = null;
  private shadow: ShadowRoot | null = null;
  private inspectorWrap: HTMLDivElement | null = null;
  private inspector: HTMLDivElement | null = null;

  private activeTrigger: HTMLElement | null = null;
  private activeSubject: Subject | null = null;
  private activeSurface: SurfaceTheme = 'dark';

  private visible = false;
  private hoveringTrigger = false;
  private hoveringInspector = false;
  private focusInInspector = false;
  /** A mark that is being given focus back; its focus event must not reopen the inspector. */
  private quietFocusTrigger: HTMLElement | null = null;
  private openedFromHoverCard = false;
  private enterTimer: number | null = null;
  private leaveTimer: number | null = null;
  private hideTimer: number | null = null;
  private listenersBound = false;
  private deepView: DeepViewController | null = null;

  constructor(deepView?: DeepViewController) {
    this.deepView = deepView ?? null;
  }

  public setDeepView(deepView: DeepViewController): void {
    this.deepView = deepView;
  }

  public isOwnNode(node: Node | null): boolean {
    if (!node) return false;
    if (this.host && (node === this.host || this.host.contains(node))) return true;
    if (this.deepView?.isOwnNode(node)) return true;
    return false;
  }

  public setSurface(surface: SurfaceTheme): void {
    this.activeSurface = surface;
    this.deepView?.setSurface(surface);
    if (this.activeSubject && this.activeTrigger && this.visible) {
      this.populateInspector(this.activeSubject, surface);
    }
  }

  private ensureMounted(): void {
    if (this.host && this.host.isConnected && this.inspectorWrap && this.inspector) {
      return;
    }

    if (this.host) {
      this.host.remove();
    }

    const host = document.createElement('div');
    host.setAttribute('data-opencred-overlay', '1');
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = POPOVER_STYLES;
    shadow.appendChild(style);

    const inspectorWrap = document.createElement('div');
    inspectorWrap.className = 'oc-inspector-wrap';
    inspectorWrap.style.display = 'none';
    inspectorWrap.setAttribute('data-open', 'false');

    inspectorWrap.addEventListener('mouseenter', () => {
      this.hoveringInspector = true;
      this.clearLeaveTimer();
    });
    inspectorWrap.addEventListener('mouseleave', (event) => {
      const next = event.relatedTarget as Node | null;
      if (next && next === this.activeTrigger) return;
      this.hoveringInspector = false;
      if (!this.hoveringTrigger) {
        this.scheduleHide();
      }
    });

    const inspector = document.createElement('div');
    inspector.className = 'oc-inspector';
    inspector.setAttribute('role', 'dialog');
    inspector.setAttribute('aria-label', 'opencred score breakdown');

    inspector.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
    });
    inspector.addEventListener('mousedown', (event) => {
      event.stopPropagation();
    });
    inspector.addEventListener('mouseup', (event) => {
      event.stopPropagation();
    });
    inspector.addEventListener('keydown', (event: KeyboardEvent) => {
      event.stopPropagation();
      this.handleInspectorKeyDown(event);
    });
    inspector.addEventListener('focusin', () => {
      this.focusInInspector = true;
      this.clearLeaveTimer();
    });
    inspector.addEventListener('focusout', (event: FocusEvent) => {
      const next = event.relatedTarget as Node | null;
      if (next && inspector.contains(next)) return;
      this.focusInInspector = false;
      // Focus going back to the mark keeps the inspector open; anywhere else closes it.
      if (next && next === this.activeTrigger) return;
      if (!this.hoveringInspector && !this.hoveringTrigger) {
        this.scheduleHide();
      }
    });

    inspectorWrap.appendChild(inspector);
    shadow.appendChild(inspectorWrap);
    (document.documentElement || document.body).appendChild(host);

    this.host = host;
    this.shadow = shadow;
    this.inspectorWrap = inspectorWrap;
    this.inspector = inspector;
    this.bindGlobalListeners();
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
    if (this.deepView?.isModalOpen()) return;
    if (event.key === 'Escape' && this.visible) {
      // With focus inside the inspector its own handler closes it and gives focus back to the mark.
      if (this.host && event.composedPath().includes(this.host)) return;
      this.hideImmediate();
    }
  };

  private handleOutsidePointerDown = (event: PointerEvent): void => {
    if (!this.visible) return;
    if (this.deepView?.isModalOpen()) return;
    const path = event.composedPath();
    if (this.host && (event.target === this.host || path.includes(this.host))) return;
    if (
      this.activeTrigger &&
      (event.target === this.activeTrigger || path.includes(this.activeTrigger))
    ) {
      return;
    }
    this.hideImmediate();
  };

  private handleViewportChange = (): void => {
    if (!this.activeTrigger || !this.visible) return;
    if (!this.activeTrigger.isConnected) {
      if (this.openedFromHoverCard && this.hoveringInspector) {
        return;
      }
      this.hideImmediate();
      return;
    }
    const rect = this.activeTrigger.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight || rect.width === 0) {
      if (this.openedFromHoverCard && this.hoveringInspector) return;
      this.hideImmediate();
      return;
    }
    this.positionInspector(rect);
  };

  private inspectorControls(): HTMLElement[] {
    if (!this.inspector) return [];
    return Array.from(this.inspector.querySelectorAll<HTMLElement>('button'));
  }

  /** Gives focus back to the mark the inspector belongs to, without that reopening the inspector. */
  private returnFocusToTrigger(trigger: HTMLElement | null, keepOpen: boolean): void {
    if (!trigger || !trigger.isConnected) return;
    if (!keepOpen) this.quietFocusTrigger = trigger;
    trigger.focus({ preventScroll: true });
    this.quietFocusTrigger = null;
  }

  /**
   * Keys inside the inspector. Up and Down move between its controls, Tab and Shift+Tab do the same
   * and step back out to the mark at either end, Escape closes it and returns to the mark.
   */
  private handleInspectorKeyDown(event: KeyboardEvent): void {
    const trigger = this.activeTrigger;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.hideImmediate();
      this.returnFocusToTrigger(trigger, false);
      return;
    }

    const isTab = event.key === 'Tab';
    if (!isTab && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;

    const controls = this.inspectorControls();
    const active = (this.shadow?.activeElement as HTMLElement | null) ?? null;
    const index = active ? controls.indexOf(active) : -1;
    const back = isTab ? event.shiftKey : event.key === 'ArrowUp';
    const nextIndex = back ? index - 1 : index + 1;
    event.preventDefault();

    const next = controls[nextIndex];
    if (index !== -1 && next) {
      next.focus({ preventScroll: true });
      return;
    }
    if (isTab || index === -1) {
      // Past either end: back to the mark, from where Tab continues through the page as usual.
      this.returnFocusToTrigger(trigger, true);
      return;
    }
    // Arrow keys wrap around.
    const wrapped = back ? controls[controls.length - 1] : controls[0];
    wrapped?.focus({ preventScroll: true });
  }

  /**
   * Keys on a focused mark. While its inspector is showing, Down moves focus to the inspector's
   * first control and Up to its last, so every control is reachable without a pointer. Tab is left
   * alone: it moves on through the page as it does without the extension.
   */
  public onTriggerKeyDown(trigger: HTMLElement, event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (this.deepView?.isModalOpen()) return;
    if (!this.visible || this.activeTrigger !== trigger) return;
    const controls = this.inspectorControls();
    const target = event.key === 'ArrowDown' ? controls[0] : controls[controls.length - 1];
    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    this.clearLeaveTimer();
    this.focusInInspector = true;
    target.focus({ preventScroll: true });
  }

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

  private clearHideTimer(): void {
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  private openDeepViewFor(
    trigger: HTMLElement | null,
    subject: Subject,
    surface: SurfaceTheme,
    category: SubScoreKey | null,
  ): void {
    if (!this.deepView) return;
    const restoreFocusTo = trigger && trigger.isConnected ? trigger : null;
    this.hideImmediate();
    this.deepView.open({
      subject,
      surface,
      initialCategory: category,
      restoreFocusTo,
    });
  }

  private populateInspector(subject: Subject, surface: SurfaceTheme): void {
    if (!this.inspector) return;
    const display = scoreDisplay(subject);
    // Rebuilding removes the focused control; remember which one so focus can be given back.
    const focusedIndex = this.focusInInspector
      ? this.inspectorControls().indexOf(this.shadow?.activeElement as HTMLElement)
      : -1;
    this.inspector.replaceChildren();
    this.inspector.setAttribute('data-theme', surface);
    this.inspector.setAttribute('aria-label', `${subject.name} opencred score breakdown`);

    // Header button, opens Deep View unfiltered:
    //   Person's name
    //   [ring] 58        94 claims ›
    const headBtn = document.createElement('button');
    headBtn.type = 'button';
    headBtn.className = 'oc-insp-head';
    headBtn.setAttribute('data-oc-open-deep', 'all');

    const nameEl = document.createElement('span');
    nameEl.className = 'oc-insp-name';
    nameEl.textContent = subject.name;
    headBtn.appendChild(nameEl);

    const headRow = document.createElement('span');
    headRow.className = 'oc-insp-head-row';

    const headLeft = document.createElement('span');
    headLeft.className = 'oc-insp-head-left';
    if (display.kind === 'score') {
      headLeft.appendChild(createStageMarkSvg(subject.score, 15, surface, display.confidence));
      const scoreEl = document.createElement('span');
      scoreEl.className = 'oc-insp-score';
      scoreEl.textContent = display.text;
      headLeft.appendChild(scoreEl);
    } else {
      // No number unless the record supports one.
      const wordsEl = document.createElement('span');
      wordsEl.className = 'oc-insp-words';
      wordsEl.textContent = display.label;
      headLeft.appendChild(wordsEl);
    }

    const headRight = document.createElement('span');
    headRight.className = 'oc-insp-head-right';
    const claimsEl = document.createElement('span');
    claimsEl.textContent = formatClaimCount(subject.n_resolved);
    headRight.appendChild(claimsEl);
    headRight.appendChild(createChevronSvg());

    headRow.appendChild(headLeft);
    headRow.appendChild(headRight);
    headBtn.appendChild(headRow);
    headBtn.setAttribute(
      'aria-label',
      `${subject.name}, ${
        display.kind === 'score' ? `score ${display.text}` : display.label
      }, ${formatClaimCount(subject.n_resolved)}. Open the record`,
    );
    headBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.openDeepViewFor(this.activeTrigger, subject, surface, null);
    });
    this.inspector.appendChild(headBtn);

    // Body: Category rows (Factual / Promises / Predictions) OR 80% range track for medium-confidence single-type
    const subs =
      display.kind === 'score'
        ? orderedSubScores(subject.sub_scores, { excludeLowConfidence: true }).filter(
            (item) => item.key !== 'guidance',
          )
        : [];
    const singleSub = subs.length === 1 ? subs[0] : undefined;
    const redundantSingleSub =
      singleSub && Math.abs(singleSub.value - subject.score) < 0.5 ? singleSub : null;
    const visibleSubs = redundantSingleSub ? [] : subs;

    const hasInterval =
      Array.isArray(subject.interval_80) &&
      subject.interval_80.length === 2 &&
      Number.isFinite(subject.interval_80[0]) &&
      Number.isFinite(subject.interval_80[1]);

    const isMedium = display.kind === 'score' && display.confidence === 'medium';
    if (visibleSubs.length > 0 || (isMedium && hasInterval)) {
      const body = document.createElement('div');
      body.className = 'oc-insp-body';

      if (visibleSubs.length > 0) {
        for (const item of visibleSubs) {
          const row = document.createElement('button');
          row.type = 'button';
          row.className = 'oc-insp-row';
          row.setAttribute('data-oc-open-deep', item.key);

          const label = document.createElement('span');
          label.className = 'oc-insp-label';
          label.textContent = item.label;

          const val = document.createElement('span');
          val.className = 'oc-insp-val';
          val.style.color = scoreTextColor(item.value, surface);
          val.textContent = formatIntegerScore(item.value);

          row.appendChild(label);
          row.appendChild(val);
          row.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            this.openDeepViewFor(this.activeTrigger, subject, surface, item.key);
          });
          body.appendChild(row);
        }
      } else if (hasInterval && subject.interval_80) {
        const low = Math.max(0, Math.min(100, subject.interval_80[0]));
        const high = Math.max(low, Math.min(100, subject.interval_80[1]));
        const point = Math.max(0, Math.min(100, subject.score));

        const rangeBtn = document.createElement('button');
        rangeBtn.type = 'button';
        rangeBtn.className = 'oc-insp-range-btn';
        rangeBtn.setAttribute('data-oc-open-deep', 'all');

        const rHead = document.createElement('div');
        rHead.className = 'oc-insp-range-head';
        const rLabel = document.createElement('span');
        rLabel.className = 'oc-insp-label';
        rLabel.textContent = '80% range';
        const rVal = document.createElement('span');
        rVal.className = 'oc-insp-val';
        rVal.textContent = `${Math.round(low)} to ${Math.round(high)}`;
        rHead.appendChild(rLabel);
        rHead.appendChild(rVal);

        const track = document.createElement('div');
        track.className = 'oc-insp-range-track';
        const span = document.createElement('div');
        span.className = 'oc-insp-range-span';
        span.style.left = `${low}%`;
        span.style.width = `${Math.max(4, high - low)}%`;
        const pt = document.createElement('div');
        pt.className = 'oc-insp-range-point';
        pt.style.left = `${point}%`;
        track.appendChild(span);
        track.appendChild(pt);

        rangeBtn.appendChild(rHead);
        rangeBtn.appendChild(track);
        rangeBtn.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.openDeepViewFor(this.activeTrigger, subject, surface, null);
        });
        body.appendChild(rangeBtn);
      }

      this.inspector.appendChild(body);
    }

    if (focusedIndex !== -1) {
      const controls = this.inspectorControls();
      (controls[focusedIndex] ?? controls[0])?.focus({ preventScroll: true });
    }
  }

  private positionInspector(rect: DOMRect): void {
    if (!this.inspectorWrap) return;
    const inspHeight = this.inspectorWrap.offsetHeight || 136;

    // Prefer floating ABOVE the ring so the post text below stays 100% readable.
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_MARGIN;
    const placeAbove = spaceAbove >= inspHeight + INSPECTOR_GAP || spaceAbove >= spaceBelow;

    const top = placeAbove
      ? Math.max(VIEWPORT_MARGIN, rect.top - inspHeight - INSPECTOR_GAP)
      : Math.min(window.innerHeight - inspHeight - INSPECTOR_GAP, rect.bottom + INSPECTOR_GAP);

    // Align the 15px ring inside the header on the exact same vertical axis as the 15px inline mark,
    // measuring the actual unscaled inner offset so alignment stays exact across Retina DPR and zoom levels.
    const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - INSPECTOR_WIDTH - VIEWPORT_MARGIN);
    let innerOffset = 13;
    const cardRing = this.inspector?.querySelector<SVGSVGElement>('.oc-insp-head-left svg');
    if (cardRing) {
      const wrapRect = this.inspectorWrap.getBoundingClientRect();
      const ringRect = cardRing.getBoundingClientRect();
      const scale =
        this.inspectorWrap.offsetWidth > 0 && wrapRect.width > 0
          ? wrapRect.width / this.inspectorWrap.offsetWidth
          : 1;
      if (ringRect.width > 0 && scale > 0) {
        innerOffset = (ringRect.left - wrapRect.left) / scale;
      }
    }
    const left = Math.max(VIEWPORT_MARGIN, Math.min(rect.left - innerOffset, maxLeft));

    this.inspectorWrap.setAttribute('data-placement', placeAbove ? 'top' : 'bottom');
    this.inspectorWrap.style.left = `${left}px`;
    this.inspectorWrap.style.top = `${top}px`;
  }

  private showInspector(trigger: HTMLElement, subject: Subject, surface: SurfaceTheme): void {
    if (!trigger.isConnected) return;
    const rect = trigger.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;

    this.clearHideTimer();
    this.ensureMounted();
    if (!this.inspectorWrap || !this.inspector) return;

    this.activeTrigger = trigger;
    this.activeSubject = subject;
    this.activeSurface = surface;
    this.openedFromHoverCard = Boolean(trigger.closest('[data-testid="HoverCard"]'));
    this.visible = true;

    // Prefetch full person detail on hover so clicking opens Deep View immediately.
    prefetchSubjectDetail(subject.slug);

    this.populateInspector(subject, surface);
    this.inspectorWrap.style.display = 'block';
    this.inspectorWrap.setAttribute('data-open', 'false');
    this.positionInspector(rect);
    void this.inspectorWrap.offsetWidth;

    window.requestAnimationFrame(() => {
      if (this.visible && this.inspectorWrap) {
        this.inspectorWrap.setAttribute('data-open', 'true');
      }
    });
  }

  private hideAnimated(): void {
    this.clearEnterTimer();
    this.clearLeaveTimer();
    this.clearHideTimer();
    this.visible = false;
    this.hoveringTrigger = false;
    this.hoveringInspector = false;
    this.focusInInspector = false;
    this.openedFromHoverCard = false;

    if (!this.inspectorWrap) {
      this.activeTrigger = null;
      this.activeSubject = null;
      return;
    }

    this.inspectorWrap.setAttribute('data-open', 'false');
    const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const finish = () => {
      this.hideTimer = null;
      if (this.visible) return;
      this.activeTrigger = null;
      this.activeSubject = null;
      if (this.inspectorWrap) {
        this.inspectorWrap.style.display = 'none';
      }
    };

    if (reduced) {
      finish();
    } else {
      this.hideTimer = window.setTimeout(finish, HIDE_ANIMATION_MS);
    }
  }

  private scheduleHide(): void {
    this.clearLeaveTimer();
    this.leaveTimer = window.setTimeout(() => {
      this.leaveTimer = null;
      if (!this.hoveringTrigger && !this.hoveringInspector && !this.focusInInspector) {
        this.hideAnimated();
      }
    }, HOVER_LEAVE_DELAY_MS);
  }

  private findNearestMarkForSlug(slug: string, refRect: DOMRect): HTMLElement | null {
    const marks = document.querySelectorAll<HTMLElement>('span[data-opencred-mark="1"]');
    let best: HTMLElement | null = null;
    let bestDist = 180;
    for (const mark of marks) {
      if (mark.getAttribute('data-opencred-slug') !== slug) continue;
      if (!mark.isConnected) continue;
      const r = mark.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const dist = Math.hypot(r.left - refRect.left, r.top - refRect.bottom);
      if (dist < bestDist) {
        bestDist = dist;
        best = mark;
      }
    }
    return best;
  }

  public syncAfterRemount(subjectLookup: (slug: string) => Subject | undefined): void {
    if (!this.activeSubject || !this.visible) return;
    if (this.activeTrigger && this.activeTrigger.isConnected) return;

    const refRect = this.inspectorWrap?.getBoundingClientRect();
    const replacement = refRect
      ? this.findNearestMarkForSlug(this.activeSubject.slug, refRect)
      : null;
    if (!replacement) {
      this.hideImmediate();
      return;
    }

    this.activeTrigger = replacement;
    const fresh = subjectLookup(this.activeSubject.slug);
    if (fresh) {
      this.activeSubject = fresh;
    }
    const rect = replacement.getBoundingClientRect();
    this.populateInspector(this.activeSubject, this.activeSurface);
    this.positionInspector(rect);
  }

  public onTriggerEnter(trigger: HTMLElement, subject: Subject, surface: SurfaceTheme): void {
    if (this.deepView?.isModalOpen()) return;

    this.hoveringTrigger = true;
    this.clearLeaveTimer();
    this.clearEnterTimer();
    if (this.visible && this.activeTrigger === trigger) return;

    this.enterTimer = window.setTimeout(() => {
      this.enterTimer = null;
      this.showInspector(trigger, subject, surface);
    }, HOVER_ENTER_DELAY_MS);
  }

  public onTriggerLeave(trigger: HTMLElement): void {
    if (this.activeTrigger === trigger) {
      this.hoveringTrigger = false;
    }
    this.clearEnterTimer();
    if (this.activeTrigger !== trigger) return;
    this.scheduleHide();
  }

  public onTriggerFocus(trigger: HTMLElement, subject: Subject, surface: SurfaceTheme): void {
    if (this.deepView?.isModalOpen()) return;
    if (this.quietFocusTrigger === trigger) return;
    this.clearEnterTimer();
    this.clearLeaveTimer();
    if (this.visible && this.activeTrigger === trigger) return;
    this.showInspector(trigger, subject, surface);
  }

  public onTriggerBlur(trigger: HTMLElement): void {
    if (this.activeTrigger !== trigger) return;
    window.requestAnimationFrame(() => {
      if (!this.hoveringInspector && !this.hoveringTrigger && !this.focusInInspector) {
        this.scheduleHide();
      }
    });
  }

  public onTriggerPointerDown(): void {
    this.clearEnterTimer();
  }

  public onTriggerClick(trigger: HTMLElement, subject: Subject, surface: SurfaceTheme): void {
    if (this.deepView?.isModalOpen()) return;
    this.openDeepViewFor(trigger, subject, surface, null);
  }

  public hideImmediate(): void {
    this.clearEnterTimer();
    this.clearLeaveTimer();
    this.clearHideTimer();
    this.visible = false;
    this.hoveringTrigger = false;
    this.hoveringInspector = false;
    this.focusInInspector = false;
    this.openedFromHoverCard = false;
    this.activeTrigger = null;
    this.activeSubject = null;

    if (this.inspectorWrap) {
      this.inspectorWrap.setAttribute('data-open', 'false');
      this.inspectorWrap.style.display = 'none';
    }
  }

  public destroy(): void {
    this.hideImmediate();
    if (this.listenersBound) {
      this.listenersBound = false;
      document.removeEventListener('keydown', this.handleKeyDown, true);
      document.removeEventListener('pointerdown', this.handleOutsidePointerDown, true);
      window.removeEventListener('scroll', this.handleViewportChange, true);
      window.removeEventListener('resize', this.handleViewportChange, true);
    }
    if (this.host) {
      this.host.remove();
    }
    this.host = null;
    this.shadow = null;
    this.inspectorWrap = null;
    this.inspector = null;
  }
}
