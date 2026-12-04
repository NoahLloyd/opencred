import {
  BUNDLED_SUBJECTS,
  mergeSubjectsWithBundled,
  parseSubject,
  validSubjectsFrom,
} from './subjects';
import type { ExtensionSettings, Subject } from './types';

export const DEFAULT_SETTINGS: ExtensionSettings = {
  enabledX: true,
  enabledLinkedIn: true,
  enabledBluesky: true,
};

export const STORAGE_KEYS = {
  settings: 'opencred_settings',
  subjects: 'opencred_subjects',
  subjectsUpdatedAt: 'opencred_subjects_updated_at',
  subjectsLastFailedAt: 'opencred_subjects_last_failed_at',
} as const;

/** Top-level copies of the three site toggles, kept so older versions of the extension read them. */
export const LEGACY_SETTING_KEYS = ['enabledX', 'enabledLinkedIn', 'enabledBluesky'] as const;

/**
 * Every key the extension writes to chrome.storage.local. The privacy policy and the Chrome Web
 * Store disclosures list exactly these; a test fails if the code writes any other key.
 */
export const ALL_STORAGE_KEYS: readonly string[] = [
  ...Object.values(STORAGE_KEYS),
  ...LEGACY_SETTING_KEYS,
];

interface StorageAreaLike {
  get: (keys: string | string[]) => Promise<Record<string, unknown>>;
  set: (items: Record<string, unknown>) => Promise<void>;
}

interface StorageApiLike {
  local: StorageAreaLike;
  onChanged?: {
    addListener: (cb: (changes: Record<string, { newValue?: unknown }>, areaName: string) => void) => void;
    removeListener: (cb: (changes: Record<string, { newValue?: unknown }>, areaName: string) => void) => void;
  };
}

interface RuntimeApiLike {
  sendMessage?: (message: unknown) => Promise<unknown> | void;
}

export interface SubjectDetailResult {
  subject: Subject | null;
  offline: boolean;
}

const MEMORY_DETAIL_TTL_MS = 5 * 60 * 1000;
const memoryDetailCache = new Map<string, { subject: Subject; fetchedAt: number }>();
const inFlightDetails = new Map<string, Promise<SubjectDetailResult>>();

function getStorageApi(): StorageApiLike | null {
  try {
    const g = globalThis as unknown as {
      browser?: { storage?: StorageApiLike };
      chrome?: { storage?: StorageApiLike };
    };
    const api = g.browser?.storage ?? g.chrome?.storage;
    if (api && api.local && typeof api.local.get === 'function') {
      return api;
    }
  } catch {
    // Running outside an extension context.
  }
  return null;
}

function getRuntimeApi(): RuntimeApiLike | null {
  try {
    const g = globalThis as unknown as {
      browser?: { runtime?: RuntimeApiLike };
      chrome?: { runtime?: RuntimeApiLike };
    };
    const api = g.browser?.runtime ?? g.chrome?.runtime;
    if (api && typeof api.sendMessage === 'function') {
      return api;
    }
  } catch {
    // Running outside an extension context.
  }
  return null;
}

export function requestSubjectsRefresh(): void {
  const runtime = getRuntimeApi();
  if (!runtime?.sendMessage) return;
  try {
    const maybePromise = runtime.sendMessage({ type: 'OPENCRED_REFRESH_SUBJECTS' });
    if (maybePromise && typeof (maybePromise as Promise<unknown>).catch === 'function') {
      void (maybePromise as Promise<unknown>).catch(() => {
        // Ignore when service worker is unavailable or running outside extension context.
      });
    }
  } catch {
    // Ignore errors outside extension context.
  }
}

export function getCachedSubjectDetail(slug: string): Subject | null {
  const entry = memoryDetailCache.get(slug);
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt > MEMORY_DETAIL_TTL_MS) {
    memoryDetailCache.delete(slug);
    return null;
  }
  return entry.subject;
}

export function fetchSubjectDetail(slug: string, options?: { force?: boolean }): Promise<SubjectDetailResult> {
  const normalized = slug.trim().toLowerCase();
  if (!normalized) {
    return Promise.resolve({ subject: null, offline: false });
  }

  if (!options?.force) {
    const cached = getCachedSubjectDetail(normalized);
    if (cached) {
      return Promise.resolve({ subject: cached, offline: false });
    }
  }

  const existing = inFlightDetails.get(normalized);
  if (existing) return existing;

  // The background service worker makes the request. The content script never fetches by itself:
  // a request from the page would carry the host site's Origin header.
  const task = (async (): Promise<SubjectDetailResult> => {
    const runtime = getRuntimeApi();
    if (!runtime?.sendMessage) {
      return { subject: null, offline: true };
    }
    try {
      const response = (await runtime.sendMessage({
        type: 'OPENCRED_FETCH_SUBJECT_DETAIL',
        slug: normalized,
        force: Boolean(options?.force),
      })) as { subject?: unknown; offline?: boolean } | undefined;

      const subject = response ? parseSubject(response.subject) : null;
      if (subject) {
        memoryDetailCache.set(normalized, { subject, fetchedAt: Date.now() });
        return { subject, offline: false };
      }
      return { subject: null, offline: Boolean(response?.offline) };
    } catch {
      return { subject: null, offline: true };
    }
  })().finally(() => {
    inFlightDetails.delete(normalized);
  });

  inFlightDetails.set(normalized, task);
  return task;
}

export function prefetchSubjectDetail(slug: string): void {
  if (!slug) return;
  if (getCachedSubjectDetail(slug)) return;
  void fetchSubjectDetail(slug).catch(() => {
    // Prefetch is best-effort.
  });
}

export async function loadSettings(): Promise<ExtensionSettings> {
  const storage = getStorageApi();
  if (!storage) return { ...DEFAULT_SETTINGS };
  try {
    const result = await storage.local.get([STORAGE_KEYS.settings, ...LEGACY_SETTING_KEYS]);
    const nested = result[STORAGE_KEYS.settings] as Partial<ExtensionSettings> | undefined;
    return {
      enabledX:
        typeof nested?.enabledX === 'boolean'
          ? nested.enabledX
          : typeof result.enabledX === 'boolean'
            ? result.enabledX
            : DEFAULT_SETTINGS.enabledX,
      enabledLinkedIn:
        typeof nested?.enabledLinkedIn === 'boolean'
          ? nested.enabledLinkedIn
          : typeof result.enabledLinkedIn === 'boolean'
            ? result.enabledLinkedIn
            : DEFAULT_SETTINGS.enabledLinkedIn,
      enabledBluesky:
        typeof nested?.enabledBluesky === 'boolean'
          ? nested.enabledBluesky
          : typeof result.enabledBluesky === 'boolean'
            ? result.enabledBluesky
            : DEFAULT_SETTINGS.enabledBluesky,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(next: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
  const current = await loadSettings();
  const merged: ExtensionSettings = {
    enabledX: typeof next.enabledX === 'boolean' ? next.enabledX : current.enabledX,
    enabledLinkedIn:
      typeof next.enabledLinkedIn === 'boolean' ? next.enabledLinkedIn : current.enabledLinkedIn,
    enabledBluesky:
      typeof next.enabledBluesky === 'boolean' ? next.enabledBluesky : current.enabledBluesky,
  };
  const storage = getStorageApi();
  if (storage) {
    try {
      await storage.local.set({
        [STORAGE_KEYS.settings]: merged,
        enabledX: merged.enabledX,
        enabledLinkedIn: merged.enabledLinkedIn,
        enabledBluesky: merged.enabledBluesky,
      });
    } catch {
      // Ignore storage write errors in non-extension contexts.
    }
  }
  return merged;
}

export async function loadSubjects(): Promise<Subject[]> {
  const storage = getStorageApi();
  if (!storage) return BUNDLED_SUBJECTS;
  try {
    const result = await storage.local.get(STORAGE_KEYS.subjects);
    const cached = validSubjectsFrom(result[STORAGE_KEYS.subjects]);
    if (cached.length > 0) {
      return mergeSubjectsWithBundled(cached);
    }
  } catch {
    // Fall back to bundled data.
  }
  return BUNDLED_SUBJECTS;
}

export async function saveSubjectsCache(subjects: Subject[]): Promise<void> {
  const storage = getStorageApi();
  if (!storage) return;
  const merged = mergeSubjectsWithBundled(subjects);
  try {
    await storage.local.set({
      [STORAGE_KEYS.subjects]: merged,
      [STORAGE_KEYS.subjectsUpdatedAt]: Date.now(),
      [STORAGE_KEYS.subjectsLastFailedAt]: 0,
    });
  } catch {
    // Ignore storage write errors.
  }
}

export async function getSubjectsUpdatedAt(): Promise<number> {
  const storage = getStorageApi();
  if (!storage) return 0;
  try {
    const result = await storage.local.get(STORAGE_KEYS.subjectsUpdatedAt);
    const ts = result[STORAGE_KEYS.subjectsUpdatedAt];
    return typeof ts === 'number' && Number.isFinite(ts) ? ts : 0;
  } catch {
    return 0;
  }
}

export async function getLastFailedAttemptAt(): Promise<number> {
  const storage = getStorageApi();
  if (!storage) return 0;
  try {
    const result = await storage.local.get(STORAGE_KEYS.subjectsLastFailedAt);
    const ts = result[STORAGE_KEYS.subjectsLastFailedAt];
    return typeof ts === 'number' && Number.isFinite(ts) ? ts : 0;
  } catch {
    return 0;
  }
}

export async function setLastFailedAttemptAt(timestamp: number): Promise<void> {
  const storage = getStorageApi();
  if (!storage) return;
  try {
    await storage.local.set({
      [STORAGE_KEYS.subjectsLastFailedAt]: timestamp,
    });
  } catch {
    // Ignore storage write errors.
  }
}

export function subscribeStorageChanges(
  onSettings: (settings: ExtensionSettings) => void,
  onSubjects: (subjects: Subject[]) => void,
): () => void {
  const storage = getStorageApi();
  if (!storage?.onChanged) return () => {};

  const listener = (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
    if (areaName !== 'local') return;
    if (
      changes[STORAGE_KEYS.settings] ||
      changes.enabledX ||
      changes.enabledLinkedIn ||
      changes.enabledBluesky
    ) {
      void loadSettings().then(onSettings);
    }
    const changed = validSubjectsFrom(changes[STORAGE_KEYS.subjects]?.newValue);
    if (changed.length > 0) {
      onSubjects(mergeSubjectsWithBundled(changed));
    }
  };

  storage.onChanged.addListener(listener);
  return () => storage.onChanged?.removeListener(listener);
}
