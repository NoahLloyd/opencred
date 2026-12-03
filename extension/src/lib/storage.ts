import { BUNDLED_SUBJECTS, isValidSubjectList } from './subjects';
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
    enabledLinkedIn: typeof next.enabledLinkedIn === 'boolean' ? next.enabledLinkedIn : current.enabledLinkedIn,
    enabledBluesky: typeof next.enabledBluesky === 'boolean' ? next.enabledBluesky : current.enabledBluesky,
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
      return cached;
    }
  } catch {
    // Fall back to bundled data.
  }
  return BUNDLED_SUBJECTS;
}

export async function saveSubjectsCache(subjects: Subject[]): Promise<void> {
  const storage = getStorageApi();
  if (!storage) return;
  try {
    await storage.local.set({
      [STORAGE_KEYS.subjects]: subjects,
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
      onSubjects(subjectsChange.newValue);
    }
  };

  storage.onChanged.addListener(listener);
  return () => storage.onChanged?.removeListener(listener);
}
