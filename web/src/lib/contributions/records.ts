import { processShared, type RecordStore } from "./store";

/**
 * Reading stored JSON records without letting one bad file stop the API. A record that is not valid
 * JSON, or not the kind of record its prefix holds (a file cut short by a crash, an empty file, a
 * stray edit), is skipped: the caller carries on as if it were not there. Each one is logged once
 * and kept on a list maintainers read through GET /api/maintainer/flags, so it is repaired or
 * removed by hand rather than silently lost.
 */

/** A stored record the API could not read and skipped. */
export interface UnreadableRecord {
  key: string;
  /** Why it was skipped, in words. */
  reason: string;
  /** When this process first skipped it. */
  first_seen_at: string;
}

type Registry = Map<string, UnreadableRecord>;

/** Skipped records by store id, shared by every copy of this module in the process; by store object for a store without an id. */
const byId = processShared("records.unreadable", () => new Map<string, Registry>());
const byStore = new WeakMap<RecordStore, Registry>();

function registryOf(store: RecordStore): Registry {
  if (store.id !== undefined) {
    let registry = byId.get(store.id);
    if (!registry) byId.set(store.id, (registry = new Map()));
    return registry;
  }
  let registry = byStore.get(store);
  if (!registry) byStore.set(store, (registry = new Map()));
  return registry;
}

/** Notes that a record was skipped. Logged the first time, and again only if the reason changes. */
export function reportUnreadable(store: RecordStore, key: string, reason: string): void {
  const registry = registryOf(store);
  const known = registry.get(key);
  if (known?.reason === reason) return;
  registry.set(key, { key, reason, first_seen_at: known?.first_seen_at ?? new Date().toISOString() });
  console.error("[opencred] skipped unreadable record " + key + ": " + reason);
}

/** Notes that a record reads again (it was repaired) or is gone, so it leaves the list. */
export function clearUnreadable(store: RecordStore, key: string): void {
  registryOf(store).delete(key);
}

/** The records this process skipped and has not since read successfully, by key. */
export function unreadableRecords(store: RecordStore): UnreadableRecord[] {
  return [...registryOf(store).values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** Says whether a parsed value is the kind of record expected, and names that kind for the report. */
export interface RecordShape<T> {
  what: string;
  accepts(value: unknown): value is T;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Any JSON object: the least a stored record can be. */
export const ANY_RECORD: RecordShape<Record<string, unknown>> = { what: "JSON object", accepts: isPlainObject };

/** A record with a string id, such as a person, document, claim or evidence item. */
export function recordWithId<T extends { id: string }>(what: string): RecordShape<T> {
  return { what, accepts: (value): value is T => isPlainObject(value) && typeof value.id === "string" && value.id !== "" };
}

/**
 * Parses one stored record. Returns null, and reports the record as unreadable, when the text is
 * not JSON or not the expected kind of record.
 */
export function parseRecord<T>(store: RecordStore, key: string, body: string, shape: RecordShape<T>): T | null {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch (error) {
    reportUnreadable(store, key, body.trim() === "" ? "the file is empty" : "not valid JSON (" + (error as Error).message + ")");
    return null;
  }
  if (!shape.accepts(value)) {
    reportUnreadable(store, key, "not a " + shape.what);
    return null;
  }
  clearUnreadable(store, key);
  return value;
}

/**
 * Every readable JSON record under a prefix, in key order. Unreadable records are skipped and
 * reported (parseRecord); a key that disappears between listing and reading is skipped silently.
 * A failure to read the store itself is not a bad record and still throws.
 */
export async function readJsonRecords<T = Record<string, unknown>>(
  store: RecordStore,
  prefix: string,
  shape: RecordShape<T> = ANY_RECORD as unknown as RecordShape<T>,
): Promise<T[]> {
  const keys = (await store.list(prefix)).filter((key) => key.endsWith(".json"));
  // A record reported earlier and since removed leaves the list of unreadable records.
  const registry = registryOf(store);
  if (registry.size > 0) {
    const present = new Set(keys);
    for (const key of [...registry.keys()]) {
      if (key.startsWith(prefix) && !present.has(key)) registry.delete(key);
    }
  }
  const bodies = await Promise.all(keys.map((key) => store.read(key)));
  const records: T[] = [];
  bodies.forEach((body, index) => {
    if (body === null) return;
    const record = parseRecord(store, keys[index]!, body, shape);
    if (record !== null) records.push(record);
  });
  return records;
}
