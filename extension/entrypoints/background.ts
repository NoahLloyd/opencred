import {
  DEFAULT_SETTINGS,
  getLastFailedAttemptAt,
  getSubjectsUpdatedAt,
  loadSettings,
  saveSettings,
  saveSubjectsCache,
  setLastFailedAttemptAt,
} from '../src/lib/storage';
import { isValidSubjectList } from '../src/lib/subjects';

const REMOTE_SUBJECTS_URL = 'https://opencred.ai/api/subjects';
const REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000;
const FAILED_ATTEMPT_COOLDOWN_MS = 5 * 60 * 1000;

let inFlightRefresh: Promise<boolean> | null = null;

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
      method: 'GET',
      headers: { Accept: 'application/json' },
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

    if (isValidSubjectList(list)) {
      await saveSubjectsCache(list);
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
    if (
      typeof message === 'object' &&
      message !== null &&
      (message as { type?: string }).type === 'OPENCRED_REFRESH_SUBJECTS'
    ) {
      void refreshSubjectsIfStale()
        .then((updated) => {
          sendResponse({ updated });
        })
        .catch(() => {
          sendResponse({ updated: false });
        });
      return true;
    }
    return undefined;
  });
});
