import {
  BUNDLED_SUBJECTS,
  isValidSubject,
  isValidSubjectList,
  mergeSubjectsWithBundled,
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
  detailCache: 'opencred_subject_detail_cache',
} as const;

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

  const task = (async (): Promise<SubjectDetailResult> => {
    // 1. Preferred path: ask background service worker (bypasses host CSP/CORB).
    const runtime = getRuntimeApi();
    if (runtime?.sendMessage) {
      try {
        const response = (await runtime.sendMessage({
          type: 'OPENCRED_FETCH_SUBJECT_DETAIL',
          slug: normalized,
          force: Boolean(options?.force),
        })) as { subject?: unknown; offline?: boolean } | undefined;

        if (response && isValidSubject(response.subject)) {
          memoryDetailCache.set(normalized, { subject: response.subject, fetchedAt: Date.now() });
          return { subject: response.subject, offline: false };
        }
        if (response && response.offline) {
          return { subject: null, offline: true };
        }
      } catch {
        // Fall through to direct fetch when running in a non-extension test fixture.
      }
    }

    // 2. Fallback path for local test harnesses where no background worker is attached.
    if (typeof fetch === 'function') {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const res = await fetch(`https://opencred.ai/api/subjects/${encodeURIComponent(normalized)}`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        if (res.ok) {
          const payload: unknown = await res.json();
          if (isValidSubject(payload)) {
            memoryDetailCache.set(normalized, { subject: payload, fetchedAt: Date.now() });
            return { subject: payload, offline: false };
          }
        }
      } catch {
        return { subject: null, offline: true };
      } finally {
        clearTimeout(timer);
      }
    }

    return { subject: null, offline: true };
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
    const result = await storage.local.get([
      STORAGE_KEYS.settings,
      'enabledX',
      'enabledLinkedIn',
      'enabledBluesky',
    ]);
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
    const cached = result[STORAGE_KEYS.subjects];
    if (isValidSubjectList(cached)) {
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
    const subjectsChange = changes[STORAGE_KEYS.subjects];
    if (subjectsChange?.newValue && isValidSubjectList(subjectsChange.newValue)) {
      onSubjects(mergeSubjectsWithBundled(subjectsChange.newValue));
    }
  };

  storage.onChanged.addListener(listener);
  return () => storage.onChanged?.removeListener(listener);
}
