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

    const isPlatformEnabled = (): boolean => {
      if (platform === 'x') return settings.enabledX;
      if (platform === 'linkedin') return settings.enabledLinkedIn;
      return settings.enabledBluesky;
    };

    const runScan = (): void => {
      debounceTimer = null;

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

    const domObserver = new MutationObserver((mutations) => {
      let hasRelevantChange = false;

      for (const mutation of mutations) {
        if (
          popover.isOwnNode(mutation.target) ||
          deepView.isOwnNode(mutation.target) ||
          isOwnMarkNode(mutation.target)
        ) {
          continue;
        }
        if (mutation.addedNodes.length === 0) continue;

        for (const node of mutation.addedNodes) {
          if (popover.isOwnNode(node) || deepView.isOwnNode(node) || isOwnMarkNode(node)) {
            continue;
          }
          if (node.nodeType === Node.ELEMENT_NODE) {
            hasRelevantChange = true;
            if (!fullScanPending) {
              pendingRoots.add(node as Element);
              if (pendingRoots.size > MAX_INCREMENTAL_ROOTS) {
                fullScanPending = true;
                pendingRoots.clear();
              }
            }
          } else if (
            node.nodeType === Node.TEXT_NODE &&
            mutation.target.nodeType === Node.ELEMENT_NODE
          ) {
            hasRelevantChange = true;
            if (!fullScanPending) {
              pendingRoots.add(mutation.target as Element);
              if (pendingRoots.size > MAX_INCREMENTAL_ROOTS) {
                fullScanPending = true;
                pendingRoots.clear();
              }
            }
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
    colorSchemeQuery?.addEventListener?.('change', handleColorSchemeChange);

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

    try {
      browser.runtime.onMessage.addListener(handleRuntimeMessage);
    } catch {
      // Ignore outside extension context.
    }

    const start = async () => {
      const [loadedSettings, loadedSubjects] = await Promise.all([
        loadSettings(),
        loadSubjects(),
      ]);
      settings = loadedSettings;
      index = buildSubjectIndex(loadedSubjects);
      cachedSurface = detectHostSurface();
      popover.setSurface(cachedSurface);
      deepView.setSurface(cachedSurface);

      requestSubjectsRefresh();

      fullScanPending = true;
      runScan();

      if (document.body) {
        domObserver.observe(document.body, {
          childList: true,
          subtree: true,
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

    const unsubscribe = subscribeStorageChanges(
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

    void start();

    window.addEventListener('pagehide', () => {
      domObserver.disconnect();
      themeObserver.disconnect();
      colorSchemeQuery?.removeEventListener?.('change', handleColorSchemeChange);
      try {
        browser.runtime.onMessage.removeListener(handleRuntimeMessage);
      } catch {
        // Ignore outside extension context.
      }
      unsubscribe();
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      popover.destroy();
      deepView.destroy();
    });
  },
});
