import { DeepViewController } from '../src/content/deep-view';
import {
  detectPlatform,
  getMountedSlugs,
  isOwnMarkNode,
  removeAllMarks,
  scanBluesky,
  scanLinkedIn,
  scanX,
} from '../src/content/matchers';
import { PopoverController } from '../src/content/popover';
import { detectHostSurface, type SurfaceTheme } from '../src/lib/score';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  loadSubjects,
  requestSubjectsRefresh,
  subscribeStorageChanges,
} from '../src/lib/storage';
import { BUNDLED_SUBJECTS, buildSubjectIndex, type SubjectIndex } from '../src/lib/subjects';
import type { ExtensionSettings } from '../src/lib/types';

const SCAN_DEBOUNCE_MS = 90;
const MAX_INCREMENTAL_ROOTS = 40;

export default defineContentScript({
  matches: [
    'https://x.com/*',
    'https://twitter.com/*',
    'https://www.linkedin.com/*',
    'https://bsky.app/*',
  ],
  runAt: 'document_idle',
  main() {
    const platform = detectPlatform();
    if (!platform) return;

    let settings: ExtensionSettings = { ...DEFAULT_SETTINGS };
    let index: SubjectIndex = buildSubjectIndex(BUNDLED_SUBJECTS);
    let cachedSurface: SurfaceTheme = detectHostSurface();
    let lastHref = window.location.href;

    const deepView = new DeepViewController();
    deepView.setSurface(cachedSurface);

    const popover = new PopoverController(deepView);
    popover.setSurface(cachedSurface);

    let debounceTimer: number | null = null;
    let fullScanPending = false;
    let remountPending = false;
    const pendingRoots = new Set<Element>();

    // start() and stop() bracket everything that listens or observes, so the script can be stopped
    // when the page is hidden and started again when the browser restores it from the back/forward
    // cache.
    let running = false;
    let generation = 0;
    let unsubscribeStorage: (() => void) | null = null;

    const isPlatformEnabled = (): boolean => {
      if (platform === 'x') return settings.enabledX;
      if (platform === 'linkedin') return settings.enabledLinkedIn;
      return settings.enabledBluesky;
    };

    const runScan = (): void => {
      debounceTimer = null;
      if (!running) return;

      if (!isPlatformEnabled()) {
        pendingRoots.clear();
        fullScanPending = false;
        remountPending = false;
        popover.hideImmediate();
        deepView.close();
        removeAllMarks();
        return;
      }

      if (window.location.href !== lastHref) {
        lastHref = window.location.href;
        popover.hideImmediate();
        fullScanPending = true;
      }

      const didRemount = remountPending;
      if (remountPending) {
        remountPending = false;
        fullScanPending = true;
        removeAllMarks();
      }

      const roots = fullScanPending ? undefined : Array.from(pendingRoots);
      pendingRoots.clear();
      fullScanPending = false;

      if (roots && roots.length === 0) return;

      if (platform === 'x') {
        scanX(index, cachedSurface, popover, roots);
      } else if (platform === 'linkedin') {
        scanLinkedIn(index, cachedSurface, popover, roots);
      } else {
        scanBluesky(index, cachedSurface, popover, roots);
      }

      if (didRemount) {
        popover.syncAfterRemount((slug) => index.bySlug.get(slug));
      }
    };

    const scheduleScan = (full = false): void => {
      if (!running) return;
      if (full) {
        fullScanPending = true;
        pendingRoots.clear();
      }
      if (debounceTimer !== null) return;
      debounceTimer = window.setTimeout(runScan, SCAN_DEBOUNCE_MS);
    };

    const refreshSurface = (): void => {
      const next = detectHostSurface();
      if (next === cachedSurface) return;
      cachedSurface = next;
      popover.setSurface(next);
      deepView.setSurface(next);
      remountPending = true;
      scheduleScan(true);
    };

    const isOwnNode = (node: Node | null): boolean =>
      popover.isOwnNode(node) || deepView.isOwnNode(node) || isOwnMarkNode(node);

    /** Queues an element for the next incremental scan. Returns false once a full scan is pending. */
    const queueRoot = (root: Element): void => {
      if (fullScanPending) return;
      pendingRoots.add(root);
      if (pendingRoots.size > MAX_INCREMENTAL_ROOTS) {
        fullScanPending = true;
        pendingRoots.clear();
      }
    };

    const domObserver = new MutationObserver((mutations) => {
      let hasRelevantChange = false;

      for (const mutation of mutations) {
        if (isOwnNode(mutation.target)) continue;

        // A page that reuses its nodes changes a name, a handle or a link address in place. The
        // element is scanned again so a mark never stays beside an account it no longer names.
        if (mutation.type === 'characterData') {
          const parent = mutation.target.parentElement;
          if (parent) {
            hasRelevantChange = true;
            queueRoot(parent);
          }
          continue;
        }
        if (mutation.type === 'attributes') {
          if (mutation.target.nodeType === Node.ELEMENT_NODE) {
            hasRelevantChange = true;
            queueRoot(mutation.target as Element);
          }
          continue;
        }

        if (mutation.addedNodes.length === 0) continue;

        for (const node of mutation.addedNodes) {
          if (isOwnNode(node)) continue;
          if (node.nodeType === Node.ELEMENT_NODE) {
            hasRelevantChange = true;
            queueRoot(node as Element);
          } else if (
            node.nodeType === Node.TEXT_NODE &&
            mutation.target.nodeType === Node.ELEMENT_NODE
          ) {
            hasRelevantChange = true;
            queueRoot(mutation.target as Element);
          }
        }
      }

      if (hasRelevantChange) {
        scheduleScan(false);
      }
    });

    const themeObserver = new MutationObserver(() => {
      refreshSurface();
    });

    const colorSchemeQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
    const handleColorSchemeChange = () => refreshSurface();

    // Allow the toolbar popup to ask who is matched on this page and open Deep View directly.
    const handleRuntimeMessage = (
      message: unknown,
      _sender: unknown,
      sendResponse: (response: unknown) => void,
    ): boolean | undefined => {
      if (typeof message !== 'object' || message === null) return undefined;
      const msg = message as { type?: string; slug?: unknown };

      if (msg.type === 'OPENCRED_GET_PAGE_SUBJECTS') {
        const slugs = getMountedSlugs();
        sendResponse({ platform, slugs });
        return false;
      }

      if (msg.type === 'OPENCRED_OPEN_DEEP_VIEW' && typeof msg.slug === 'string') {
        const subject = index.bySlug.get(msg.slug);
        if (subject) {
          popover.hideImmediate();
          deepView.open({ subject, surface: cachedSurface });
          sendResponse({ ok: true });
          return false;
        }
        sendResponse({ ok: false });
        return false;
      }

      return undefined;
    };

    const start = async (): Promise<void> => {
      if (running) return;
      running = true;
      generation += 1;
      const thisGeneration = generation;

      try {
        browser.runtime.onMessage.addListener(handleRuntimeMessage);
      } catch {
        // Ignore outside extension context.
      }
      colorSchemeQuery?.addEventListener?.('change', handleColorSchemeChange);
      unsubscribeStorage = subscribeStorageChanges(
        (nextSettings) => {
          settings = nextSettings;
          scheduleScan(true);
        },
        (nextSubjects) => {
          index = buildSubjectIndex(nextSubjects);
          remountPending = true;
          scheduleScan(true);
        },
      );

      const [loadedSettings, loadedSubjects] = await Promise.all([
        loadSettings(),
        loadSubjects(),
      ]);
      // The page was hidden (or hidden and restored) while the settings were loading.
      if (!running || thisGeneration !== generation) return;

      settings = loadedSettings;
      index = buildSubjectIndex(loadedSubjects);
      cachedSurface = detectHostSurface();
      popover.setSurface(cachedSurface);
      deepView.setSurface(cachedSurface);
      lastHref = window.location.href;

      requestSubjectsRefresh();

      // Marks left on a restored page are rebuilt from the current settings and subjects.
      remountPending = true;
      runScan();

      if (document.body) {
        domObserver.observe(document.body, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ['href'],
        });
        themeObserver.observe(document.body, {
          attributes: true,
          attributeFilter: ['class', 'style', 'data-theme'],
        });
      }
      if (document.documentElement) {
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['class', 'style', 'data-theme'],
        });
      }
    };

    const stop = (): void => {
      if (!running) return;
      running = false;
      generation += 1;

      domObserver.disconnect();
      themeObserver.disconnect();
      colorSchemeQuery?.removeEventListener?.('change', handleColorSchemeChange);
      try {
        browser.runtime.onMessage.removeListener(handleRuntimeMessage);
      } catch {
        // Ignore outside extension context.
      }
      unsubscribeStorage?.();
      unsubscribeStorage = null;
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      pendingRoots.clear();
      fullScanPending = false;
      popover.destroy();
      deepView.destroy();
    };

    void start();

    window.addEventListener('pagehide', stop);
    // A page restored from the back/forward cache comes back with everything above stopped and no
    // new run of this script, so it is started again here.
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) void start();
    });
  },
});
