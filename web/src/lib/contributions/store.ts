import { randomBytes } from "node:crypto";
import { link, mkdir, open, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { get, list, put } from "@vercel/blob";

/**
 * Where the contribution API keeps its JSON records. Keys are slash-separated paths such as
 * "contributions/ct_….json". Contributions and the records derived from them are created once and
 * never replaced (create); only server-owned state such as a document's archive status is replaced (write).
 */
export interface RecordStore {
  /** The record's text, or null when the key does not exist. */
  read(key: string): Promise<string | null>;
  /** Writes a new record; throws RecordExistsError when the key already exists. */
  create(key: string, body: string): Promise<void>;
  /** Writes a record, replacing any existing one. */
  write(key: string, body: string): Promise<void>;
  /** Every key under a prefix ending in "/", sorted. */
  list(prefix: string): Promise<string[]>;
  /** Optional housekeeping, run by the cron job: removes what interrupted writes left behind. */
  sweep?(): Promise<{ temp_files_removed: number }>;
  /** Optional. Stores with the same id hold the same records, so what this process knows about one holds for the other. */
  readonly id?: string;
}

/**
 * What a store offers so its records can be kept in memory between requests (record-cache.ts):
 * cheap ways to tell that the records under a prefix, or one record, may have changed.
 */
export interface CacheableRecordStore extends RecordStore {
  readonly id: string;
  /**
   * A value that changes whenever a record directly under the prefix is added, removed or replaced,
   * with the time of the latest such change in milliseconds; null when the prefix holds nothing.
   */
  stamp(prefix: string): Promise<{ value: string; at_ms: number } | null>;
  /** A value that differs whenever the record was replaced or rewritten; null when the key does not exist. */
  signature(key: string): Promise<string | null>;
  /** The record's text with the signature of exactly that text; null when the key does not exist. */
  readWithSignature(key: string): Promise<{ body: string; signature: string } | null>;
}

export function isCacheableStore(store: RecordStore): store is CacheableRecordStore {
  const candidate = store as Partial<CacheableRecordStore>;
  return typeof candidate.id === "string" && typeof candidate.stamp === "function" && typeof candidate.signature === "function" && typeof candidate.readWithSignature === "function";
}

export class RecordExistsError extends Error {
  constructor(readonly key: string) {
    super("record already exists: " + key);
    this.name = "RecordExistsError";
  }
}

const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*(\/[A-Za-z0-9][A-Za-z0-9._:-]*)*$/;

function assertKey(key: string): void {
  if (!KEY_PATTERN.test(key) || key.split("/").some((part) => part === "." || part === "..")) {
    throw new Error("invalid record key: " + JSON.stringify(key));
  }
}

function assertPrefix(prefix: string): void {
  if (!prefix.endsWith("/")) throw new Error("record prefix must end in /: " + JSON.stringify(prefix));
  assertKey(prefix.slice(0, -1));
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Most record files this process reads at once, however many reads are asked for together. */
export const MAX_OPEN_RECORD_FILES = 64;

/** A temp file a write left behind is removed once it is this old; a write in progress is far younger. */
export const STALE_TEMP_FILE_MS = 5 * 60_000;

/** The temp files this store writes: the record's name, twelve hex digits and ".tmp". */
const TEMP_FILE_PATTERN = /\.[0-9a-f]{12}\.tmp$/;

/**
 * A value shared by every copy of a module in this process. Next.js can bundle a module into more
 * than one server chunk, each with its own module state; a value kept here is the same in all of them.
 */
export function processShared<T>(name: string, create: () => T): T {
  const registry = globalThis as unknown as Record<symbol, T | undefined>;
  const key = Symbol.for("opencred." + name);
  return (registry[key] ??= create());
}

/** Runs tasks with at most `width` in progress; the rest wait their turn in order. */
class Slots {
  private free: number;
  private readonly waiting: (() => void)[] = [];

  constructor(width: number) {
    this.free = width;
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.free > 0) this.free -= 1;
    else await new Promise<void>((proceed) => this.waiting.push(proceed));
    try {
      return await task();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.free += 1;
    }
  }
}

/**
 * One set of slots for every file system store in the process, so reading a whole store (thousands
 * of records asked for at once) never holds more than MAX_OPEN_RECORD_FILES files open. Node opens
 * a file per pending read and fails with EMFILE at the process's descriptor limit otherwise.
 */
const readSlots = processShared("store.read-slots", () => new Slots(MAX_OPEN_RECORD_FILES));

/** Keys written through this process's file system stores, by root and watched prefix, until taken. */
const watchedWrites = processShared("store.watched-writes", () => new Map<string, Map<string, Set<string>>>());

/** Listeners notified immediately when this process writes a key under a watched prefix. */
const writeListeners = processShared(
  "store.write-listeners",
  () => new Map<string, Map<string, Set<(key: string) => void>>>(),
);

/**
 * Starts recording which keys under a prefix this process writes to the file system store at `root`
 * (through any FileSystemRecordStore on that directory). take() returns the keys written since the
 * last call, so a cache can re-read exactly those records. Writes by another process are not seen
 * here; FileSystemRecordStore.stamp and signature are what reveal those.
 */
export function watchRecordWrites(root: string, prefix: string): { take(): string[]; stop(): void } {
  const id = resolve(root);
  let prefixes = watchedWrites.get(id);
  if (!prefixes) watchedWrites.set(id, (prefixes = new Map()));
  const keys = prefixes.get(prefix) ?? new Set<string>();
  prefixes.set(prefix, keys);
  return {
    take() {
      const taken = [...keys];
      keys.clear();
      return taken;
    },
    stop() {
      const current = watchedWrites.get(id);
      if (current?.get(prefix) === keys) current.delete(prefix);
      if (current?.size === 0) watchedWrites.delete(id);
    },
  };
}

/**
 * Calls `listener` whenever this process writes a key under `prefix` in the file system store at
 * `root`. Returns an unsubscribe function. Used by live streams so accepted contributions wake
 * connected clients without waiting for a poll interval.
 */
export function subscribeRecordWrites(root: string, prefix: string, listener: (key: string) => void): () => void {
  const id = resolve(root);
  let prefixes = writeListeners.get(id);
  if (!prefixes) writeListeners.set(id, (prefixes = new Map()));
  let listeners = prefixes.get(prefix);
  if (!listeners) prefixes.set(prefix, (listeners = new Set()));
  listeners.add(listener);
  return () => {
    const currentPrefixes = writeListeners.get(id);
    const currentListeners = currentPrefixes?.get(prefix);
    if (!currentListeners) return;
    currentListeners.delete(listener);
    if (currentListeners.size === 0) currentPrefixes?.delete(prefix);
    if (currentPrefixes?.size === 0) writeListeners.delete(id);
  };
}

function noteWrite(root: string, key: string): void {
  const prefixes = watchedWrites.get(root);
  if (prefixes) {
    for (const [prefix, keys] of prefixes) {
      if (key.startsWith(prefix)) keys.add(key);
    }
  }
  const listenerPrefixes = writeListeners.get(root);
  if (listenerPrefixes) {
    for (const [prefix, listeners] of listenerPrefixes) {
      if (!key.startsWith(prefix)) continue;
      for (const listener of [...listeners]) {
        try {
          listener(key);
        } catch {
          // Listener errors must never interfere with store writes.
        }
      }
    }
  }
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

/**
 * Records as files under a root directory: a Railway volume in production, a local directory in
 * development and tests. A record is written to a temp file beside it and then linked (create) or
 * renamed (write) into place, so a reader never sees half a record from a write in progress.
 */
export class FileSystemRecordStore implements CacheableRecordStore {
  /** The root as an absolute path: stores with the same id hold the same records. */
  readonly id: string;

  constructor(readonly root: string) {
    this.id = resolve(root);
  }

  private path(key: string): string {
    assertKey(key);
    return join(this.root, ...key.split("/"));
  }

  private async writeTemp(path: string, body: string): Promise<string> {
    await mkdir(dirname(path), { recursive: true });
    const temp = path + "." + randomBytes(6).toString("hex") + ".tmp";
    await writeFile(temp, body, "utf8");
    return temp;
  }

  async read(key: string): Promise<string | null> {
    const path = this.path(key);
    try {
      return await readSlots.run(() => readFile(path, "utf8"));
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  /**
   * The record's text with the signature of the file it was read from (see signature), or null when
   * the key does not exist. Both come from one open file, so the signature is of exactly that text.
   */
  async readWithSignature(key: string): Promise<{ body: string; signature: string } | null> {
    const path = this.path(key);
    try {
      return await readSlots.run(async () => {
        const handle = await open(path, "r");
        try {
          const stats = await handle.stat({ bigint: true });
          return { body: await handle.readFile("utf8"), signature: [stats.ino, stats.size, stats.mtimeNs].join(":") };
        } finally {
          await handle.close();
        }
      });
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  /**
   * A value that differs whenever the record's file was replaced or rewritten: its inode, size and
   * modification time. Null when the key does not exist.
   */
  async signature(key: string): Promise<string | null> {
    const path = this.path(key);
    try {
      const stats = await readSlots.run(() => stat(path, { bigint: true }));
      return [stats.ino, stats.size, stats.mtimeNs].join(":");
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  /**
   * The modification time of the prefix's directory, which changes whenever a record directly under
   * it is added, removed or replaced by rename, by this process or any other. Null when the
   * directory does not exist. It says nothing about records in subdirectories, or about a file
   * rewritten in place.
   */
  async stamp(prefix: string): Promise<{ value: string; at_ms: number } | null> {
    assertPrefix(prefix);
    try {
      const stats = await stat(this.path(prefix.slice(0, -1)), { bigint: true });
      return { value: String(stats.mtimeNs), at_ms: Number(stats.mtimeMs) };
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  async create(key: string, body: string): Promise<void> {
    const path = this.path(key);
    const temp = await this.writeTemp(path, body);
    try {
      await link(temp, path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new RecordExistsError(key);
      throw error;
    } finally {
      await unlink(temp);
    }
    noteWrite(this.id, key);
  }

  async write(key: string, body: string): Promise<void> {
    const path = this.path(key);
    await rename(await this.writeTemp(path, body), path);
    noteWrite(this.id, key);
  }

  /**
   * Calls onFile with the key of every record file under a directory, and onTemp with the path of
   * every temp file this store wrote there. `keyPrefix` is the directory's own key followed by "/",
   * or "" for the root.
   */
  private async walk(dir: string, keyPrefix: string, onFile: (key: string) => void, onTemp: (path: string) => void): Promise<void> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (isMissing(error)) return;
      throw error;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) await this.walk(join(dir, entry.name), keyPrefix + entry.name + "/", onFile, onTemp);
      else if (!entry.isFile()) continue;
      else if (TEMP_FILE_PATTERN.test(entry.name)) onTemp(join(dir, entry.name));
      else if (!entry.name.endsWith(".tmp")) onFile(keyPrefix + entry.name);
    }
  }

  /**
   * Removes temp files older than STALE_TEMP_FILE_MS: what a write leaves behind when the process
   * stops between writing the temp file and putting it in place. Returns how many were removed.
   */
  private async removeStaleTemps(paths: readonly string[]): Promise<number> {
    let removed = 0;
    for (const path of paths) {
      try {
        if (Date.now() - (await stat(path)).mtimeMs < STALE_TEMP_FILE_MS) continue;
        await unlink(path);
        removed += 1;
      } catch (error) {
        // Gone already (its write finished, or another sweep removed it), or not removable: either way it is never read.
        if (!isMissing(error)) console.error("[opencred] could not remove stale temp file " + path + ": " + (error as Error).message);
      }
    }
    return removed;
  }

  async list(prefix: string): Promise<string[]> {
    assertPrefix(prefix);
    const keys: string[] = [];
    const temps: string[] = [];
    await this.walk(this.path(prefix.slice(0, -1)), prefix, (key) => keys.push(key), (path) => temps.push(path));
    if (temps.length > 0) await this.removeStaleTemps(temps);
    return keys.sort(compareStrings);
  }

  /** Removes every stale temp file in the store (see removeStaleTemps); the cron job calls this once a run. */
  async sweep(): Promise<{ temp_files_removed: number }> {
    const temps: string[] = [];
    await this.walk(this.root, "", () => {}, (path) => temps.push(path));
    return { temp_files_removed: await this.removeStaleTemps(temps) };
  }
}

/**
 * Records in a private Vercel Blob store, used when BLOB_READ_WRITE_TOKEN is set. Create relies on
 * Blob refusing to overwrite an existing pathname. Reads of keys under immutablePrefixes are cached
 * in memory for the life of the server instance, since those records are never replaced.
 */
export class VercelBlobRecordStore implements RecordStore {
  private readonly cache = new Map<string, string>();

  constructor(
    private readonly token: string,
    private readonly immutablePrefixes: readonly string[] = [],
  ) {}

  private cacheable(key: string): boolean {
    return this.immutablePrefixes.some((prefix) => key.startsWith(prefix));
  }

  async read(key: string): Promise<string | null> {
    assertKey(key);
    const cached = this.cache.get(key);
    if (cached !== undefined) return cached;
    const result = await get(key, { access: "private", token: this.token, useCache: false });
    if (result === null || result.statusCode !== 200) return null;
    const body = await new Response(result.stream).text();
    if (this.cacheable(key)) this.cache.set(key, body);
    return body;
  }

  private async put(key: string, body: string, allowOverwrite: boolean): Promise<void> {
    assertKey(key);
    await put(key, body, {
      access: "private",
      token: this.token,
      addRandomSuffix: false,
      allowOverwrite,
      contentType: key.endsWith(".json") ? "application/json" : "text/plain; charset=utf-8",
    });
  }

  async create(key: string, body: string): Promise<void> {
    if (this.cache.has(key)) throw new RecordExistsError(key);
    try {
      await this.put(key, body, false);
    } catch (error) {
      if (/already exists/i.test((error as Error).message)) throw new RecordExistsError(key);
      throw error;
    }
    if (this.cacheable(key)) this.cache.set(key, body);
  }

  async write(key: string, body: string): Promise<void> {
    await this.put(key, body, true);
    this.cache.delete(key);
  }

  async list(prefix: string): Promise<string[]> {
    assertPrefix(prefix);
    const keys: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ prefix, cursor, token: this.token, limit: 1000 });
      keys.push(...page.blobs.map((blob) => blob.pathname));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return keys.sort(compareStrings);
  }
}

/** Prefixes whose records are created once and never replaced. */
export const IMMUTABLE_RECORD_PREFIXES = ["contributions/", "claims/", "evidence/", "persons/", "assignments/", "archive/texts/", "agent-keys/"];

export class StorageNotConfiguredError extends Error {
  constructor() {
    super("Storage is not configured: attach a Railway volume (or set OPENCRED_DATA_DIR to a persistent directory) to accept contributions on Railway");
    this.name = "StorageNotConfiguredError";
  }
}

/** A store that reads nothing and refuses writes, for a Railway deployment with no persistent storage. */
class UnconfiguredRecordStore implements RecordStore {
  async read(): Promise<string | null> {
    return null;
  }
  async create(): Promise<void> {
    throw new StorageNotConfiguredError();
  }
  async write(): Promise<void> {
    throw new StorageNotConfiguredError();
  }
  async list(): Promise<string[]> {
    return [];
  }
}

/**
 * The store for this process. Files under OPENCRED_DATA_DIR, or under the mount path of the Railway
 * volume attached to the service (RAILWAY_VOLUME_MOUNT_PATH), are the default. A private Vercel Blob
 * store is used only while BLOB_READ_WRITE_TOKEN is set, which exists to copy records off Vercel (see
 * web/scripts/copy-blob-records.ts). On Railway without a volume the container disk is wiped on every
 * deploy, so the API serves the seed records and refuses writes rather than lose them. Locally the
 * default directory is ".opencred-data" in the working directory.
 */
export function storeFromEnvironment(env: Record<string, string | undefined> = process.env): RecordStore {
  const token = env.BLOB_READ_WRITE_TOKEN;
  if (token) return new VercelBlobRecordStore(token, IMMUTABLE_RECORD_PREFIXES);
  const dir = env.OPENCRED_DATA_DIR || env.RAILWAY_VOLUME_MOUNT_PATH;
  if (dir) return new FileSystemRecordStore(dir);
  if (env.RAILWAY_ENVIRONMENT) return new UnconfiguredRecordStore();
  return new FileSystemRecordStore(join(process.cwd(), ".opencred-data"));
}
