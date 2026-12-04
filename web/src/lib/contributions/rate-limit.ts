import { ANY_RECORD, parseRecord } from "./records";
import { RecordExistsError, type RecordStore } from "./store";

/**
 * The hourly limit on an account's contributions, held under parallel requests.
 *
 * Counting the stored contributions of the last hour (submissionsInLastHour) is right for requests
 * that arrive one after another, and wrong for requests that arrive together: each counts before
 * any of them has stored anything, so all of them pass. This module adds a reservation that only
 * one request can win. Every contribution an account stores takes the next number in the account's
 * sequence, "rate-limit/<contributor>/<n>.json", and the store creates a key at most once, so no two
 * requests hold the same number. A request may take number n only when number n - limit was taken
 * an hour or more ago. Any limit + 1 consecutive numbers therefore span more than an hour, which is
 * the limit: at most `limit` stored contributions in any hour.
 *
 * Limits: the time recorded is the contribution's submitted_at, taken when its request arrived, so
 * two requests whose checks take different times can take numbers out of time order by up to the
 * length of a request; the hour is exact to that margin. A reservation whose contribution was then
 * not stored (the write after it failed) still counts. One small record is kept per stored
 * contribution, and the account's records are listed on each submission.
 */

const HOUR_MS = 3_600_000;

/** One reserved submission. */
export interface HourlyReservation {
  n: number;
  contributor: string;
  /** The contribution's submitted_at. */
  at: string;
  contribution_id: string;
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}

function prefixFor(contributor: string): string {
  return "rate-limit/" + contributor + "/";
}

function numberOf(key: string, prefix: string): number | null {
  const match = /^(\d+)\.json$/.exec(key.slice(prefix.length));
  return match ? Number(match[1]) : null;
}

/**
 * Reserves one stored contribution for the account, or returns false when the account already has
 * `limit` in the hour before `now`. Atomic: of requests arriving together, exactly as many win as
 * the limit leaves room for.
 */
export async function reserveHourlySubmission(store: RecordStore, contributor: string, limit: number, now: Date, contributionId: string): Promise<boolean> {
  if (limit <= 0) return false;
  const prefix = prefixFor(contributor);
  let next = 0;
  for (const key of await store.list(prefix)) {
    const n = numberOf(key, prefix);
    if (n !== null && n >= next) next = n + 1;
  }
  for (;;) {
    if (next >= limit) {
      const key = prefix + (next - limit) + ".json";
      const body = await store.read(key);
      // A reservation that is missing or unreadable holds nobody back: it is reported and treated as long past.
      const earlier = body === null ? null : (parseRecord(store, key, body, ANY_RECORD) as Partial<HourlyReservation> | null);
      if (earlier && now.getTime() - Date.parse(String(earlier.at)) < HOUR_MS) return false;
    }
    const reservation: HourlyReservation = { n: next, contributor, at: now.toISOString(), contribution_id: contributionId };
    try {
      await store.create(prefix + next + ".json", json(reservation));
      return true;
    } catch (error) {
      if (!(error instanceof RecordExistsError)) throw error;
      // Another request took this number between the listing and the write: try the one after it.
      next += 1;
    }
  }
}
