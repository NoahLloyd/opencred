import { clearUnreadable, parseRecord, type RecordShape } from "./records";
import { watchRecordWrites, type CacheableRecordStore } from "./store";

/**
 * Parsed records of a store kept in memory between requests, and brought up to date before each use
 * by reading only what changed. Nothing here is trusted on its own: every sync asks the store
 * whether each prefix changed, so a record written by any path (this request, the cron route,
 * another process, a maintainer's shell) is picked up.
 *
 * How a prefix is brought up to date:
 *
 * - Its stamp (the directory's modification time) is read. When it is unchanged since the last sync,
 *   had settled by then, and this process wrote nothing under the prefix, the prefix is current.
 * - Otherwise the keys are listed. New keys are read, missing keys are dropped, and keys this
 *   process wrote (watchRecordWrites) are read again, so a replaced record is current at once.
 * - Records replaced by something other than this process are found by comparing each file's
 *   signature (inode, size, modification time) with the one it was read under. That costs a stat
 *   per record, so it is done only for prefixes whose records are replaced (`replaceable`), and only
 *   when the stamp changed without a write of this process's own, or once every VERIFY_INTERVAL_MS.
 *
 * A stamp younger than STAMP_SETTLE_MS is not relied on: file systems record modification times in
 * coarse steps, so a second change within the same step would leave the stamp as it was. Until the
 * stamp has settled the keys are listed again on every sync, and the first sync that finds it
 * settled compares the signatures once more, which catches a record replaced within that step.
 *
 * Limits: a record under a create-once prefix that another process rewrites in place is not seen
 * until the server restarts, and a replaceable record changed by another process while this process
 * keeps writing under the same prefix can take up to VERIFY_INTERVAL_MS to be seen.
 */

/** A stamp is relied on only once it is this old. */
export const STAMP_SETTLE_MS = 3000;

/** Every prefix is listed again, and every replaceable record's signature compared, at least this often. */
export const VERIFY_INTERVAL_MS = 60_000;

export interface CachedPrefix {
  /** A flat prefix ending in "/": its records sit directly under it, not in subdirectories. */
  prefix: string;
  shape: RecordShape<unknown>;
  /** True when records under the prefix are replaced after they are first written. */
  replaceable: boolean;
}

interface PrefixState {
  spec: CachedPrefix;
  /** Readable records by key. */
  records: Map<string, unknown>;
  /** The signature each replaceable record was read under. */
  signatures: Map<string, string>;
  /** Keys that are present but unreadable. */
  skipped: Set<string>;
  /** The stamp at the last sync: null when the prefix held nothing, undefined before the first sync. */
  stamp: string | null | undefined;
  settled: boolean;
  verifiedAt: number;
  /** Goes up whenever the set of readable records or one of them changes. */
  version: number;
  sorted: unknown[] | null;
  writes: { take(): string[]; stop(): void };
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export class RecordCache {
  private readonly prefixes = new Map<string, PrefixState>();
  private running: Promise<void> = Promise.resolve();
  private queued: Promise<void> | null = null;

  constructor(
    private store: CacheableRecordStore,
    specs: readonly CachedPrefix[],
  ) {
    for (const spec of specs) {
      this.prefixes.set(spec.prefix, {
        spec,
        records: new Map(),
        signatures: new Map(),
        skipped: new Set(),
        stamp: undefined,
        settled: false,
        verifiedAt: 0,
        version: 0,
        sorted: null,
        writes: watchRecordWrites(store.id, spec.prefix),
      });
    }
  }

  /** Stops recording this process's writes for the cache; call when the cache is dropped. */
  close(): void {
    for (const state of this.prefixes.values()) state.writes.stop();
  }

  /**
   * Brings every prefix up to date with the store. Syncs run one at a time, and a caller always gets
   * a sync that starts after its call, so it sees everything written before it asked. Callers that
   * arrive while one sync runs share the next.
   */
  sync(store: CacheableRecordStore): Promise<void> {
    this.store = store;
    if (!this.queued) {
      const previous = this.running;
      const next = (async () => {
        await previous.catch(() => undefined);
        // From here on a new caller needs a later sync: this one may already have passed what it wrote.
        this.queued = null;
        const outcomes = await Promise.allSettled([...this.prefixes.values()].map((state) => this.reconcile(state, this.store)));
        const failed = outcomes.find((outcome) => outcome.status === "rejected");
        if (failed) throw (failed as PromiseRejectedResult).reason;
      })();
      this.queued = next;
      this.running = next;
    }
    return this.queued;
  }

  /** A value that differs whenever any cached record differs. */
  version(): string {
    return [...this.prefixes.values()].map((state) => state.version).join(".");
  }

  /** The readable records under a prefix, in key order. The array and its records are shared: do not change them. */
  records<T>(prefix: string): readonly T[] {
    const state = this.prefixes.get(prefix);
    if (!state) throw new Error("prefix is not cached: " + prefix);
    state.sorted ??= [...state.records.keys()].sort(compareStrings).map((key) => state.records.get(key));
    return state.sorted as T[];
  }

  private async reconcile(state: PrefixState, store: CacheableRecordStore): Promise<void> {
    const { spec } = state;
    // The stamp is read before the keys are listed, so a change that lands in between is seen next time.
    const stamp = await store.stamp(spec.prefix);
    const written = state.writes.take();
    const now = Date.now();
    const first = state.stamp === undefined;
    const changed = first || (stamp?.value ?? null) !== state.stamp;
    const settledNow = stamp === null || now - stamp.at_ms >= STAMP_SETTLE_MS;
    // The stamp was too young to rely on at the last sync and has not moved since: now that it is settled, one full comparison closes the gap.
    const settling = !first && !changed && !state.settled && settledNow;
    const verify = first || settling || now - state.verifiedAt >= VERIFY_INTERVAL_MS;
    if (!changed && state.settled && written.length === 0 && !verify) return;

    try {
      const keys = (await store.list(spec.prefix)).filter((key) => key.endsWith(".json"));
      const present = new Set(keys);
      const toRead = new Set<string>();
      for (const key of keys) {
        if (!state.records.has(key) && !state.skipped.has(key)) toRead.add(key);
      }
      for (const key of written) {
        if (present.has(key)) toRead.add(key);
      }
      // A skipped record may have been repaired since.
      if (changed || verify) {
        for (const key of state.skipped) {
          if (present.has(key)) toRead.add(key);
        }
      }
      if (spec.replaceable && (verify || (changed && written.length === 0))) {
        const known = keys.filter((key) => state.signatures.has(key) && !toRead.has(key));
        const current = await Promise.all(known.map((key) => store.signature(key)));
        known.forEach((key, index) => {
          if (current[index] !== state.signatures.get(key)) toRead.add(key);
        });
      }

      let dirty = false;
      const forget = (key: string) => {
        if (state.records.delete(key)) dirty = true;
        state.signatures.delete(key);
        if (state.skipped.delete(key)) clearUnreadable(store, key);
      };
      for (const key of [...state.records.keys(), ...state.skipped]) {
        if (!present.has(key)) forget(key);
      }

      const reading = [...toRead];
      const results = await Promise.all(
        reading.map(async (key) => {
          if (spec.replaceable) return store.readWithSignature(key);
          const body = await store.read(key);
          return body === null ? null : { body, signature: "" };
        }),
      );
      reading.forEach((key, index) => {
        const result = results[index];
        // Gone between the listing and the read.
        if (!result) return forget(key);
        const record = parseRecord(store, key, result.body, spec.shape);
        if (record === null) {
          if (state.records.delete(key)) dirty = true;
          state.signatures.delete(key);
          state.skipped.add(key);
          return;
        }
        state.skipped.delete(key);
        state.records.set(key, record);
        if (spec.replaceable) state.signatures.set(key, result.signature);
        dirty = true;
      });

      if (dirty) {
        state.version += 1;
        state.sorted = null;
      }
      state.stamp = stamp?.value ?? null;
      state.settled = settledNow;
      if (verify) state.verifiedAt = now;
    } catch (error) {
      // Nothing about the prefix can be relied on as complete: the next sync starts from the listing and compares every signature.
      state.stamp = undefined;
      throw error;
    }
  }
}
