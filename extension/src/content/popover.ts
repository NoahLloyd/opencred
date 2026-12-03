import { formatIntegerScore } from '../lib/format';
import {
  createStageMarkSvg,
  normalizeConfidence,
  type SurfaceTheme,
} from '../lib/score';
import { prefetchSubjectDetail } from '../lib/storage';
import type { Subject } from '../lib/types';
import type { DeepViewController } from './deep-view';

const VIEWPORT_MARGIN = 12;
const PILL_ENTER_DELAY_MS = 70;
const PILL_LEAVE_DELAY_MS = 120;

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

/* --- Hover Inline Pill Expand --- */
.oc-pill {
  all: unset;
  box-sizing: border-box;
  position: fixed;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 7px 0 4px;
  border-radius: 999px;
  cursor: pointer;
  pointer-events: auto;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.01em;
  opacity: 0;
  transform: scale(0.94);
  transform-origin: left center;
  transition: opacity 100ms cubic-bezier(0.16, 1, 0.3, 1), transform 120ms cubic-bezier(0.16, 1, 0.3, 1);
  background: var(--oc-pill-bg);
  color: var(--oc-ink-1);
  border: 1px solid var(--oc-pill-border);
  box-shadow: var(--oc-pill-shadow);
}

.oc-pill[data-open="true"] {
  opacity: 1;
  transform: scale(1);
}

.oc-pill:focus-visible {
  outline: 2px solid var(--oc-focus);
  outline-offset: 1px;
}

.oc-pill[data-theme="light"] {
  --oc-pill-bg: #FFFFFF;
  --oc-pill-border: #E2E2E4;
  --oc-pill-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
  --oc-ink-1: #1C1C1C;
  --oc-ink-3: #6B6B6B;
  --oc-sep: #E6E6E8;
  --oc-focus: rgba(28, 28, 28, 0.30);
}

.oc-pill[data-theme="dark"] {
  --oc-pill-bg: #18181B;
  --oc-pill-border: rgba(255, 255, 255, 0.14);
  --oc-pill-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 2px 8px rgba(0, 0, 0, 0.55);
  --oc-ink-1: #F2F2F2;
  --oc-ink-3: #9A9AA3;
  --oc-sep: rgba(255, 255, 255, 0.14);
  --oc-focus: rgba(255, 255, 255, 0.32);
}

.oc-pill-sep {
  width: 1px;
  height: 10px;
  background: var(--oc-sep);
  margin: 0 1px;
}

.oc-pill-range {
  font-size: 11.5px;
  font-weight: 400;
  color: var(--oc-ink-3);
}
`;

export class PopoverController {
  private host: HTMLDivElement | null = null;
  private shadow: ShadowRoot | null = null;
  private pill: HTMLButtonElement | null = null;

  private activeTrigger: HTMLElement | null = null;
  private activeSubject: Subject | null = null;
  private activeSurface: SurfaceTheme = 'dark';

  private pillVisible = false;
  private hoveringTrigger = false;
  private hoveringPill = false;
  private enterTimer: number | null = null;
  private leaveTimer: number | null = null;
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
    if (this.activeSubject && this.activeTrigger && this.pillVisible) {
      this.populatePill(this.activeSubject, surface);
    }
  }

  private ensureMounted(): void {
    if (this.host && this.host.isConnected && this.pill) {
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

    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'oc-pill';
    pill.style.display = 'none';
    pill.setAttribute('aria-haspopup', 'dialog');

    pill.addEventListener('mouseenter', () => {
      this.hoveringPill = true;
      this.clearLeaveTimer();
    });
    pill.addEventListener('mouseleave', (event) => {
      const next = event.relatedTarget as Node | null;
      if (next && next === this.activeTrigger) return;
      this.hoveringPill = false;
      if (!this.hoveringTrigger) {
        this.scheduleHidePill();
      }
    });
    pill.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
    });
    pill.addEventListener('mousedown', (event) => {
      event.stopPropagation();
    });
    pill.addEventListener('mouseup', (event) => {
      event.stopPropagation();
    });
    pill.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.activeTrigger && !this.activeTrigger.isConnected && this.activeSubject) {
        const replacement = this.findNearestMarkForSlug(
          this.activeSubject.slug,
          pill.getBoundingClientRect(),
        );
        if (replacement) {
          this.activeTrigger = replacement;
        }
      }
      if (this.activeSubject) {
        this.openDeepView(this.activeTrigger, this.activeSubject, this.activeSurface);
      } else {
        this.hideImmediate();
      }
    });

    shadow.appendChild(pill);
    (document.documentElement || document.body).appendChild(host);

    this.host = host;
    this.shadow = shadow;
    this.pill = pill;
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
    if (event.key === 'Escape' && this.pillVisible) {
      this.hideImmediate();
    }
  };

  private handleOutsidePointerDown = (event: PointerEvent): void => {
    if (!this.pillVisible) return;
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
    if (!this.activeTrigger || !this.pillVisible) return;
    if (!this.activeTrigger.isConnected) {
      this.hideImmediate();
      return;
    }
    const rect = this.activeTrigger.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight || rect.width === 0) {
      this.hideImmediate();
      return;
    }
    this.positionPill(rect);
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

  private populatePill(subject: Subject, surface: SurfaceTheme): void {
    if (!this.pill) return;
    const confidence = normalizeConfidence(subject.confidence);
    this.pill.replaceChildren();
    this.pill.setAttribute('data-theme', surface);
    this.pill.setAttribute(
      'aria-label',
      `${subject.name}, opencred score ${formatIntegerScore(subject.score)}. Click to view full record`,
    );

    this.pill.appendChild(createStageMarkSvg(subject.score, 14, surface, confidence));
    const scoreEl = document.createElement('span');
    scoreEl.textContent = formatIntegerScore(subject.score);
    this.pill.appendChild(scoreEl);

    if (
      confidence === 'medium' &&
      Array.isArray(subject.interval_80) &&
      subject.interval_80.length === 2 &&
      Number.isFinite(subject.interval_80[0]) &&
      Number.isFinite(subject.interval_80[1])
    ) {
      const sep = document.createElement('span');
      sep.className = 'oc-pill-sep';
      sep.setAttribute('aria-hidden', 'true');
      this.pill.appendChild(sep);

      const rangeEl = document.createElement('span');
      rangeEl.className = 'oc-pill-range';
      rangeEl.textContent = `${Math.round(subject.interval_80[0])} to ${Math.round(subject.interval_80[1])}`;
      this.pill.appendChild(rangeEl);
    }
  }

  private positionPill(rect: DOMRect): void {
    if (!this.pill) return;
    const pillHeight = 22;
    const rawLeft = rect.left - 5;
    const pillRect = this.pill.getBoundingClientRect();
    const pillWidth = pillRect.width || 46;
    const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - pillWidth - VIEWPORT_MARGIN);
    const left = Math.max(VIEWPORT_MARGIN, Math.min(rawLeft, maxLeft));
    const top = Math.round(rect.top + rect.height / 2 - pillHeight / 2);

    this.pill.style.left = `${Math.round(left)}px`;
    this.pill.style.top = `${top}px`;
  }

  private showPill(trigger: HTMLElement, subject: Subject, surface: SurfaceTheme): void {
    if (!trigger.isConnected) return;
    this.ensureMounted();
    if (!this.pill) return;

    this.activeTrigger = trigger;
    this.activeSubject = subject;
    this.activeSurface = surface;
    this.pillVisible = true;

    // Warm full person detail on hover so clicking opens Deep View immediately.
    prefetchSubjectDetail(subject.slug);

    this.populatePill(subject, surface);
    this.pill.style.display = 'inline-flex';
    this.pill.setAttribute('data-open', 'false');
    this.positionPill(trigger.getBoundingClientRect());

    window.requestAnimationFrame(() => {
      if (this.pillVisible && this.pill) {
        this.pill.setAttribute('data-open', 'true');
      }
    });
  }

  private scheduleHidePill(): void {
    this.clearLeaveTimer();
    this.leaveTimer = window.setTimeout(() => {
      this.leaveTimer = null;
      if (!this.hoveringTrigger && !this.hoveringPill) {
        this.hideImmediate();
      }
    }, PILL_LEAVE_DELAY_MS);
  }

  private openDeepView(trigger: HTMLElement | null, subject: Subject, surface: SurfaceTheme): void {
    if (!this.deepView) return;
    const restoreFocusTo = trigger && trigger.isConnected ? trigger : null;
    this.hideImmediate();
    this.deepView.open({
      subject,
      surface,
      initialCategory: null,
      restoreFocusTo,
    });
  }

  private findNearestMarkForSlug(slug: string, refRect: DOMRect): HTMLElement | null {
    const marks = document.querySelectorAll<HTMLElement>(`span[data-opencred-mark="1"]`);
    let best: HTMLElement | null = null;
    let bestDist = 48; // Must be near the same spot (remounted in place, not a distant tweet)
    for (const mark of marks) {
      if (mark.getAttribute('data-opencred-slug') !== slug) continue;
      if (!mark.isConnected) continue;
      const r = mark.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const dist = Math.hypot(r.left - refRect.left, r.top - refRect.top);
      if (dist < bestDist) {
        bestDist = dist;
        best = mark;
      }
    }
    return best;
  }

  public syncAfterRemount(subjectLookup: (slug: string) => Subject | undefined): void {
    if (!this.activeSubject || !this.pillVisible) return;
    if (this.activeTrigger && this.activeTrigger.isConnected) return;

    const refRect = this.pill?.getBoundingClientRect();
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
    this.populatePill(this.activeSubject, this.activeSurface);
    this.positionPill(rect);
  }

  public onTriggerEnter(trigger: HTMLElement, subject: Subject, surface: SurfaceTheme): void {
    if (this.deepView?.isModalOpen()) return;

    this.hoveringTrigger = true;
    this.clearLeaveTimer();
    this.clearEnterTimer();
    if (this.pillVisible && this.activeTrigger === trigger) return;

    this.enterTimer = window.setTimeout(() => {
      this.enterTimer = null;
      this.showPill(trigger, subject, surface);
    }, PILL_ENTER_DELAY_MS);
  }

  public onTriggerLeave(trigger: HTMLElement): void {
    if (this.activeTrigger === trigger) {
      this.hoveringTrigger = false;
    }
    this.clearEnterTimer();
    if (this.activeTrigger !== trigger) return;
    this.scheduleHidePill();
  }

  public onTriggerFocus(trigger: HTMLElement, subject: Subject, surface: SurfaceTheme): void {
    if (this.deepView?.isModalOpen()) return;
    this.clearEnterTimer();
    this.clearLeaveTimer();
    this.showPill(trigger, subject, surface);
  }

  public onTriggerBlur(trigger: HTMLElement): void {
    if (this.activeTrigger !== trigger) return;
    window.requestAnimationFrame(() => {
      if (!this.hoveringPill && !this.hoveringTrigger) {
        this.scheduleHidePill();
      }
    });
  }

  public onTriggerPointerDown(): void {
    this.clearEnterTimer();
  }

  public onTriggerClick(trigger: HTMLElement, subject: Subject, surface: SurfaceTheme): void {
    if (this.deepView?.isModalOpen()) return;
    this.openDeepView(trigger, subject, surface);
  }

  public hideImmediate(): void {
    this.clearEnterTimer();
    this.clearLeaveTimer();
    this.pillVisible = false;
    this.hoveringTrigger = false;
    this.hoveringPill = false;
    this.activeTrigger = null;
    this.activeSubject = null;

    if (this.pill) {
      this.pill.setAttribute('data-open', 'false');
      this.pill.style.display = 'none';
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
    this.pill = null;
  }
}
