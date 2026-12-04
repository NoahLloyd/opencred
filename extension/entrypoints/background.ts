import {
  DEFAULT_SETTINGS,
  getLastFailedAttemptAt,
  getSubjectsUpdatedAt,
  loadSettings,
  saveSettings,
  saveSubjectsCache,
  setLastFailedAttemptAt,
} from '../src/lib/storage';
import { parseSubject, validSubjectsFrom } from '../src/lib/subjects';
import type { Subject } from '../src/lib/types';

/**
 * The only two requests the extension's own code makes, both from this service worker:
 *   GET https://opencred.ai/api/subjects          the public list, at most once every 6 hours
 *   GET https://opencred.ai/api/subjects/<slug>   one public record, when a mark is hovered or
 *                                                 focused, or Deep View is opened
 * Both are sent without cookies and without a referrer. The API answers with
 * Access-Control-Allow-Origin: *, so no host permission is needed.
 */
const REMOTE_SUBJECTS_URL = 'https://opencred.ai/api/subjects';
const REQUEST_OPTIONS = {
  method: 'GET',
  headers: { Accept: 'application/json' },
  credentials: 'omit',
  referrerPolicy: 'no-referrer',
} as const;
const REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000;
const FAILED_ATTEMPT_COOLDOWN_MS = 5 * 60 * 1000;
const DETAIL_TTL_MS = 5 * 60 * 1000;
const MAX_CACHED_DETAILS = 24;

let inFlightRefresh: Promise<boolean> | null = null;
const detailCache = new Map<string, { subject: Subject; fetchedAt: number }>();
const inFlightDetails = new Map<string, Promise<{ subject: Subject | null; offline: boolean }>>();

async function performRefresh(): Promise<boolean> {
  const [updatedAt, lastFailedAttemptAt] = await Promise.all([
    getSubjectsUpdatedAt(),
    getLastFailedAttemptAt(),
  ]);

  if (updatedAt > 0 && Date.now() - updatedAt < REFRESH_INTERVAL_MS) {
    return false;
  }

  if (lastFailedAttemptAt > 0 && Date.now() - lastFailedAttemptAt < FAILED_ATTEMPT_COOLDOWN_MS) {
    return false;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(REMOTE_SUBJECTS_URL, {
      ...REQUEST_OPTIONS,
      signal: controller.signal,
    });

    if (!response.ok) {
      await setLastFailedAttemptAt(Date.now());
      return false;
    }

    const payload: unknown = await response.json();
    const list = Array.isArray(payload)
      ? payload
      : typeof payload === 'object' && payload !== null && 'subjects' in payload
        ? (payload as { subjects: unknown }).subjects
        : null;

    // An entry with an unexpected value is skipped; the rest of the list is still used.
    const subjects = validSubjectsFrom(list);
    if (subjects.length > 0) {
      await saveSubjectsCache(subjects);
      return true;
    }

    await setLastFailedAttemptAt(Date.now());
  } catch {
    await setLastFailedAttemptAt(Date.now());
    // Silent fallback: bundled src/data/subjects.json remains active.
  } finally {
    clearTimeout(timer);
  }
  return false;
}

function refreshSubjectsIfStale(): Promise<boolean> {
  if (!inFlightRefresh) {
    inFlightRefresh = performRefresh().finally(() => {
      inFlightRefresh = null;
    });
  }
  return inFlightRefresh;
}

function storeDetailCache(slug: string, subject: Subject): void {
  if (detailCache.has(slug)) {
    detailCache.delete(slug);
  }
  detailCache.set(slug, { subject, fetchedAt: Date.now() });
  while (detailCache.size > MAX_CACHED_DETAILS) {
    const oldest = detailCache.keys().next().value;
    if (!oldest) break;
    detailCache.delete(oldest);
  }
}

async function fetchSubjectDetailInBackground(
  rawSlug: string,
  force = false,
): Promise<{ subject: Subject | null; offline: boolean }> {
  const slug = rawSlug.trim().toLowerCase();
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
    return { subject: null, offline: false };
  }

  if (!force) {
    const cached = detailCache.get(slug);
    if (cached && Date.now() - cached.fetchedAt < DETAIL_TTL_MS) {
      return { subject: cached.subject, offline: false };
    }
  }

  const existing = inFlightDetails.get(slug);
  if (existing) return existing;

  const task = (async (): Promise<{ subject: Subject | null; offline: boolean }> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`${REMOTE_SUBJECTS_URL}/${encodeURIComponent(slug)}`, {
        ...REQUEST_OPTIONS,
        signal: controller.signal,
      });

      if (!response.ok) {
        return { subject: null, offline: response.status >= 500 };
      }

      const subject = parseSubject(await response.json());
      if (subject) {
        storeDetailCache(slug, subject);
        return { subject, offline: false };
      }
      return { subject: null, offline: false };
    } catch {
      return { subject: null, offline: true };
    } finally {
      clearTimeout(timer);
    }
  })().finally(() => {
    inFlightDetails.delete(slug);
  });

  inFlightDetails.set(slug, task);
  return task;
}

export default defineBackground(() => {
  const init = async () => {
    const current = await loadSettings();
    await saveSettings({
      enabledX: typeof current.enabledX === 'boolean' ? current.enabledX : DEFAULT_SETTINGS.enabledX,
      enabledLinkedIn:
        typeof current.enabledLinkedIn === 'boolean'
          ? current.enabledLinkedIn
          : DEFAULT_SETTINGS.enabledLinkedIn,
      enabledBluesky:
        typeof current.enabledBluesky === 'boolean'
          ? current.enabledBluesky
          : DEFAULT_SETTINGS.enabledBluesky,
    });
    void refreshSubjectsIfStale();
  };

  browser.runtime.onInstalled.addListener(() => {
    void init();
  });

  browser.runtime.onStartup.addListener(() => {
    void refreshSubjectsIfStale();
  });

  browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    if (typeof message !== 'object' || message === null) {
      return undefined;
    }

    const msg = message as { type?: string; slug?: unknown; force?: unknown };

    if (msg.type === 'OPENCRED_REFRESH_SUBJECTS') {
      void refreshSubjectsIfStale()
        .then((updated) => {
          sendResponse({ updated });
        })
        .catch(() => {
          sendResponse({ updated: false });
        });
      return true;
    }

    if (msg.type === 'OPENCRED_FETCH_SUBJECT_DETAIL' && typeof msg.slug === 'string') {
      void fetchSubjectDetailInBackground(msg.slug, Boolean(msg.force))
        .then((result) => {
          sendResponse(result);
        })
        .catch(() => {
          sendResponse({ subject: null, offline: true });
        });
      return true;
    }

    return undefined;
  });
});
