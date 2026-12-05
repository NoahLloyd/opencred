import { afterEach, describe, expect, it } from 'bun:test';
import { createRequire } from 'node:module';
import { DeepViewController } from '../src/content/deep-view';
import type { Subject } from '../src/lib/types';

const requireFromWxt = createRequire(import.meta.resolve('wxt'));
const { parseHTML } = requireFromWxt('linkedom') as {
  parseHTML: (html: string) => {
    window: Window;
    document: Document;
    HTMLElement: typeof HTMLElement;
    Element: typeof Element;
    Node: typeof Node;
    Event: typeof Event;
  };
};

interface DomSandbox {
  cleanup: () => void;
  document: Document;
  window: Window;
  shadows: WeakMap<Element, HTMLElement>;
  wheelListeners: Array<(event: WheelEvent) => void>;
}

function createDomSandbox(): DomSandbox {
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    Element: globalThis.Element,
    Node: globalThis.Node,
  };

  const parsed = parseHTML(
    '<!doctype html><html style="overflow-y: scroll; overscroll-behavior-y: none;"><body style="margin: 0;"><main></main></body></html>',
  );
  const { window: win, document: doc, HTMLElement: HtmlEl, Element: El, Node: DomNode } = parsed;

  const shadows = new WeakMap<Element, HTMLElement>();
  const wheelListeners: Array<(event: WheelEvent) => void> = [];

  // Minimal closed shadow root shim backed by a container element so DeepViewController can render.
  const proto = HtmlEl.prototype as unknown as {
    attachShadow?: (init: ShadowRootInit) => HTMLElement;
  };
  proto.attachShadow = function () {
    const root = doc.createElement('div');
    shadows.set(this as unknown as Element, root);
    return root;
  };

  // Track window wheel/touchmove listeners directly so tests can dispatch synthetic events.
  const origAdd = win.addEventListener.bind(win);
  const origRemove = win.removeEventListener.bind(win);
  win.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: unknown) => {
    if (type === 'wheel' && typeof listener === 'function') {
      wheelListeners.push(listener as (event: WheelEvent) => void);
      return;
    }
    if (type === 'touchmove') return;
    origAdd(type, listener, options as boolean);
  }) as typeof win.addEventListener;
  win.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: unknown) => {
    if (type === 'wheel' && typeof listener === 'function') {
      const idx = wheelListeners.indexOf(listener as (event: WheelEvent) => void);
      if (idx !== -1) wheelListeners.splice(idx, 1);
      return;
    }
    if (type === 'touchmove') return;
    origRemove(type, listener, options as boolean);
  }) as typeof win.removeEventListener;

  (win as unknown as { requestAnimationFrame: (cb: FrameRequestCallback) => number }).requestAnimationFrame = () => 0;
  (win as unknown as { matchMedia: () => { matches: boolean } }).matchMedia = () => ({ matches: true });
  (win as unknown as { getComputedStyle: (el: Element) => { overflowY: string; overflowX: string } }).getComputedStyle = (
    el: Element,
  ) => {
    const cls = el.getAttribute?.('class') ?? '';
    if (cls.includes('oc-claim-list') || cls.includes('oc-canvas-body')) {
      return { overflowY: 'auto', overflowX: 'visible' };
    }
    return { overflowY: 'visible', overflowX: 'visible' };
  };

  Object.assign(globalThis, {
    window: win,
    document: doc,
    HTMLElement: HtmlEl,
    Element: El,
    Node: DomNode,
  });

  return {
    document: doc,
    window: win,
    shadows,
    wheelListeners,
    cleanup() {
      Object.assign(globalThis, prev);
    },
  };
}

function makeSubject(): Subject {
  return {
    slug: 'test-person',
    name: 'Test Person',
    role: 'Researcher',
    avatar: null,
    x_handle: 'testperson',
    linkedin_slug: null,
    bluesky_handle: null,
    score: 72,
    confidence: 'high',
    n_resolved: 20,
    sub_scores: {
      factual: { score: 75, n_resolved: 10, confidence: 'high' },
      prediction: { score: 69, n_resolved: 10, confidence: 'high' },
    },
    claims: Array.from({ length: 20 }, (_, i) => ({
      id: `claim-${i + 1}`,
      type: i % 2 === 0 ? 'factual' : 'prediction',
      outcome: 'true',
      quote: `Claim number ${i + 1}`,
      proposition: `Proposition number ${i + 1}`,
      said_on: '2025-01-01',
      source_title: 'Source',
      source_url: 'https://example.org/post',
      judges_disagree: false,
    })),
  };
}

let activeSandbox: DomSandbox | null = null;
afterEach(() => {
  activeSandbox?.cleanup();
  activeSandbox = null;
});

describe('DeepViewController scroll behavior', () => {
  it('never mutates html or body overflow styles on open or close', () => {
    const sandbox = createDomSandbox();
    activeSandbox = sandbox;

    const controller = new DeepViewController();
    const htmlStyleBefore = sandbox.document.documentElement.getAttribute('style');
    const bodyStyleBefore = sandbox.document.body.getAttribute('style');

    controller.open({ subject: makeSubject(), surface: 'dark' });
    expect(sandbox.document.documentElement.getAttribute('style')).toBe(htmlStyleBefore);
    expect(sandbox.document.body.getAttribute('style')).toBe(bodyStyleBefore);
    expect(sandbox.wheelListeners.length).toBe(1);

    controller.close();
    expect(sandbox.document.documentElement.getAttribute('style')).toBe(htmlStyleBefore);
    expect(sandbox.document.body.getAttribute('style')).toBe(bodyStyleBefore);
    expect(sandbox.wheelListeners.length).toBe(0);

    controller.destroy();
  });

  it('blocks background wheel events outside the modal while allowing scrollable modal panes', () => {
    const sandbox = createDomSandbox();
    activeSandbox = sandbox;

    const controller = new DeepViewController();
    controller.open({ subject: makeSubject(), surface: 'light' });

    const host = sandbox.document.querySelector('[data-opencred-deep-view="1"]')!;
    const shadow = sandbox.shadows.get(host)!;
    const backdrop = shadow.querySelector('.oc-backdrop')!;
    const winEl = shadow.querySelector('.oc-window')!;
    const listEl = shadow.querySelector<HTMLElement>('.oc-claim-list')!;
    const firstItem = listEl.querySelector<HTMLElement>('.oc-claim-item')!;

    // Give the claim list scrollable dimensions.
    Object.defineProperty(listEl, 'scrollHeight', { value: 900, configurable: true });
    Object.defineProperty(listEl, 'clientHeight', { value: 300, configurable: true });
    listEl.scrollTop = 100;

    const dispatchWheel = (path: EventTarget[], deltaY: number, ctrlKey = false) => {
      let prevented = false;
      const ev = {
        deltaX: 0,
        deltaY,
        ctrlKey,
        composedPath: () => path,
        preventDefault: () => {
          prevented = true;
        },
      } as unknown as WheelEvent;
      for (const listener of [...sandbox.wheelListeners]) listener(ev);
      return prevented;
    };

    // Wheel over the backdrop (outside windowEl) must be prevented.
    expect(dispatchWheel([backdrop, shadow, host], 120)).toBe(true);

    // Wheel inside the scrollable claim list while mid-scroll must be allowed.
    expect(dispatchWheel([firstItem, listEl, winEl, backdrop], 120)).toBe(false);
    expect(dispatchWheel([firstItem, listEl, winEl, backdrop], -120)).toBe(false);

    // Wheel past the top boundary of the claim list must be prevented so it never chains to the feed.
    listEl.scrollTop = 0;
    expect(dispatchWheel([firstItem, listEl, winEl, backdrop], -120)).toBe(true);
    expect(dispatchWheel([firstItem, listEl, winEl, backdrop], 120)).toBe(false);

    // Wheel past the bottom boundary of the claim list must be prevented.
    listEl.scrollTop = 600;
    expect(dispatchWheel([firstItem, listEl, winEl, backdrop], 120)).toBe(true);
    expect(dispatchWheel([firstItem, listEl, winEl, backdrop], -120)).toBe(false);

    // Pinch-to-zoom (ctrlKey=true) must not be blocked.
    expect(dispatchWheel([backdrop, shadow, host], 120, true)).toBe(false);

    controller.destroy();
  });

  it('preserves sidebar claim list scrollTop when selecting another claim', () => {
    const sandbox = createDomSandbox();
    activeSandbox = sandbox;

    const controller = new DeepViewController();
    controller.open({ subject: makeSubject(), surface: 'light' });

    const host = sandbox.document.querySelector('[data-opencred-deep-view="1"]')!;
    const shadow = sandbox.shadows.get(host)!;
    const listBefore = shadow.querySelector<HTMLElement>('.oc-claim-list')!;
    listBefore.scrollTop = 260;

    const claimBtn = shadow.querySelector<HTMLButtonElement>('[data-oc-claim-id="claim-12"]')!;
    claimBtn.click();

    const listAfter = shadow.querySelector<HTMLElement>('.oc-claim-list')!;
    expect(listAfter.scrollTop).toBe(260);
    expect(
      shadow.querySelector('[data-oc-claim-id="claim-12"]')?.getAttribute('aria-selected'),
    ).toBe('true');

    controller.destroy();
  });
});
