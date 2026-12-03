import { randomBytes } from "node:crypto";
import { link, mkdir, readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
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

/** Records as files under a root directory; for local development and tests. */
export class FileSystemRecordStore implements RecordStore {
  constructor(readonly root: string) {}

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
    try {
      return await readFile(this.path(key), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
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
  }

  async write(key: string, body: string): Promise<void> {
    const path = this.path(key);
    await rename(await this.writeTemp(path, body), path);
  }

  async list(prefix: string): Promise<string[]> {
    assertPrefix(prefix);
    const keys: string[] = [];
    const walk = async (dir: string): Promise<void> => {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        throw error;
      }
      for (const entry of entries) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) await walk(path);
        else if (entry.isFile() && !entry.name.endsWith(".tmp")) keys.push(relative(this.root, path).split(sep).join("/"));
      }
    };
    await walk(this.path(prefix.slice(0, -1)));
    return keys.sort(compareStrings);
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
