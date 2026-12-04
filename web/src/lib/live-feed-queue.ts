/**
 * Pure state machine for pacing incoming live activity rows so new agent checks roll into the top
 * of "Recent agent checks" one at a time while existing rows update their ages in place.
 */

const MAX_SEEN_IDS = 200;

export interface LiveFeedItem<T extends { id: string }> {
  row: T;
  /** True while the row should show its fresh-arrival entrance highlight. */
  fresh: boolean;
  /** Timestamp when this row rolled in live; null for rows from the initial snapshot. */
  arrivedAt: number | null;
  /** True while a displaced bottom row collapses out before removal. */
  exiting?: boolean;
}

export interface LiveFeedState<T extends { id: string }> {
  initialized: boolean;
  items: LiveFeedItem<T>[];
  /** New rows waiting to roll in, oldest-new first so the newest lands on top last. */
  queue: T[];
  seenIds: string[];
  /** Increments every time a live row rolls in, used to pulse the Live indicator. */
  arrivalCount: number;
  /** Timestamp of the most recent live roll-in, used to pace consecutive arrivals smoothly. */
  lastDequeueAt: number | null;
}

export function createInitialLiveFeedState<T extends { id: string }>(): LiveFeedState<T> {
  return {
    initialized: false,
    items: [],
    queue: [],
    seenIds: [],
    arrivalCount: 0,
    lastDequeueAt: null,
  };
}

/**
 * Delay between consecutive rolled-in checks: crisp 420ms for 1–3 arrivals, faster 240ms when a
 * larger burst arrives so the feed catches up quickly without feeling frantic.
 */
export function rollCadenceMs(queueLength: number): number {
  return queueLength > 3 ? 240 : 420;
}

/**
 * Reconciles the latest newest-first server rows into the live feed state.
 * - The first non-empty snapshot populates the list immediately without fake-rolling old items.
 * - Later snapshots update visible/queued rows in place (keeping ticking ages fresh) and enqueue
 *   any unseen rows in chronological order so they roll in one by one at the top.
 */
export function reconcileLiveFeedRows<T extends { id: string }>(
  state: LiveFeedState<T>,
  incomingRows: readonly T[],
  maxVisible: number,
  ready = true,
): LiveFeedState<T> {
  if (!state.initialized) {
    if (!ready) return state;
    const initial = incomingRows.slice(0, maxVisible);
    return {
      initialized: true,
      items: initial.map((row) => ({ row, fresh: false, arrivedAt: null })),
      queue: [],
      seenIds: incomingRows.map((row) => row.id).slice(0, MAX_SEEN_IDS),
      arrivalCount: 0,
      lastDequeueAt: null,
    };
  }

  const byId = new Map(incomingRows.map((row) => [row.id, row]));
  const seen = new Set(state.seenIds);

  // Update visible and queued rows in place so ticking ages and hydrated avatars stay current.
  const nextItems = state.items.map((item) => {
    const updated = byId.get(item.row.id);
    return updated && updated !== item.row ? { ...item, row: updated } : item;
  });

  const nextQueue = state.queue.map((row) => byId.get(row.id) ?? row);

  // Incoming rows are newest-first; take unseen ones (capped to maxVisible) oldest-first.
  const unseenNewestFirst = incomingRows.filter((row) => !seen.has(row.id));
  if (unseenNewestFirst.length === 0) {
    return {
      ...state,
      items: nextItems,
      queue: nextQueue,
    };
  }

  const toEnqueue = unseenNewestFirst.slice(0, maxVisible).reverse();
  const nextSeen = [...unseenNewestFirst.map((row) => row.id), ...state.seenIds];
  const uniqueSeen: string[] = [];
  const added = new Set<string>();
  for (const id of nextSeen) {
    if (added.has(id)) continue;
    added.add(id);
    uniqueSeen.push(id);
    if (uniqueSeen.length >= MAX_SEEN_IDS) break;
  }

  return {
    ...state,
    items: nextItems,
    queue: [...nextQueue, ...toEnqueue],
    seenIds: uniqueSeen,
  };
}

/**
 * Moves the next queued row to the top of the visible list, marking any displaced bottom row as
 * exiting so it can smoothly collapse out.
 */
export function dequeueNextLiveRow<T extends { id: string }>(
  state: LiveFeedState<T>,
  maxVisible: number,
  nowMs: number,
): LiveFeedState<T> {
  if (state.queue.length === 0) return state;
  const [nextRow, ...restQueue] = state.queue;
  if (!nextRow) return state;

  const active = state.items.filter((item) => !item.exiting && item.row.id !== nextRow.id);
  const combined: LiveFeedItem<T>[] = [
    { row: nextRow, fresh: true, arrivedAt: nowMs },
    ...active,
  ];

  const visible = combined.slice(0, maxVisible);
  const displaced = combined[maxVisible];
  const items = displaced
    ? [...visible, { ...displaced, exiting: true }]
    : visible;

  return {
    ...state,
    items,
    queue: restQueue,
    arrivalCount: state.arrivalCount + 1,
    lastDequeueAt: nowMs,
  };
}

/** Removes bottom rows whose collapse transition has completed. */
export function pruneExitingLiveRows<T extends { id: string }>(
  state: LiveFeedState<T>,
): LiveFeedState<T> {
  if (!state.items.some((item) => item.exiting)) return state;
  return {
    ...state,
    items: state.items.filter((item) => !item.exiting),
  };
}

/** Clears the fresh-arrival highlight once a row has settled. */
export function clearSettledFreshFlags<T extends { id: string }>(
  state: LiveFeedState<T>,
  nowMs: number,
  freshDurationMs: number,
): LiveFeedState<T> {
  let changed = false;
  const items = state.items.map((item) => {
    if (item.fresh && item.arrivedAt !== null && nowMs - item.arrivedAt >= freshDurationMs) {
      changed = true;
      return { ...item, fresh: false };
    }
    return item;
  });
  return changed ? { ...state, items } : state;
}
