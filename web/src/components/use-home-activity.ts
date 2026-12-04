"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { ActivitySummary } from "@/lib/activity";
import { HOME_ACTIVITY_LIMIT, homeActivityFrom, type HomeActivity } from "@/lib/home-activity";
import { startVisiblePoll } from "@/components/visible-poll";

const FALLBACK_POLL_MS = 5_000;
const SSE_RETRY_MS = 30_000;
const INITIAL_FETCH_FALLBACK_MS = 2_500;
const FAST_CLOCK_MS = 1_000;
const SLOW_CLOCK_MS = 15_000;
const SUB_MINUTE_MS = 60_000;

export interface HomeActivityState {
  activity: HomeActivity | null;
  now: number;
  /** Increments when live activity changes after initial hydration (new check or active count change). */
  pulseCount: number;
}

const SERVER_SNAPSHOT: HomeActivityState = { activity: null, now: 0, pulseCount: 0 };

let cached: HomeActivityState = SERVER_SNAPSHOT;
const listeners = new Set<() => void>();
let activeSubscribers = 0;

let eventSource: EventSource | null = null;
let stopFallbackPoll: (() => void) | null = null;
let sseRetryTimer: number | null = null;
let initialFetchTimer: number | null = null;
let clockTimer: number | null = null;
let visibilityCleanup: (() => void) | null = null;
let sseFailures = 0;

function emit(next: HomeActivityState) {
  cached = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): HomeActivityState {
  return cached;
}

function getServerSnapshot(): HomeActivityState {
  return SERVER_SNAPSHOT;
}

function isTabVisible(): boolean {
  return typeof document === "undefined" || document.visibilityState === "visible";
}

function clearClockTimer() {
  if (clockTimer !== null) {
    window.clearTimeout(clockTimer);
    clockTimer = null;
  }
}

function hasSubMinuteRow(activity: HomeActivity | null, now: number): boolean {
  if (!activity || activity.rows.length === 0) return false;
  return activity.rows.some((row) => {
    const parsed = Date.parse(row.at);
    return Number.isFinite(parsed) && now - parsed < SUB_MINUTE_MS;
  });
}

function scheduleClockTick() {
  clearClockTimer();
  if (activeSubscribers <= 0 || !isTabVisible() || !cached.activity) return;
  const interval = hasSubMinuteRow(cached.activity, Date.now()) ? FAST_CLOCK_MS : SLOW_CLOCK_MS;
  clockTimer = window.setTimeout(() => {
    clockTimer = null;
    if (activeSubscribers <= 0 || !isTabVisible() || !cached.activity) return;
    emit({ activity: cached.activity, now: Date.now(), pulseCount: cached.pulseCount });
    scheduleClockTick();
  }, interval);
}

function applySummary(summary: ActivitySummary) {
  const nextActivity = homeActivityFrom(summary);
  const prevActivity = cached.activity;
  let nextPulse = cached.pulseCount;
  if (prevActivity !== null) {
    const prevIds = new Set(prevActivity.rows.map((row) => row.id));
    const hasNewRow = nextActivity.rows.some((row) => !prevIds.has(row.id));
    const countChanged = nextActivity.activeCount !== prevActivity.activeCount;
    if (hasNewRow || countChanged) {
      nextPulse += 1;
    }
  }
  emit({ activity: nextActivity, now: Date.now(), pulseCount: nextPulse });
  scheduleClockTick();
}

async function fetchOnce() {
  try {
    const response = await fetch(`/api/activity?limit=${HOME_ACTIVITY_LIMIT}&live=1`, {
      cache: "no-store",
    });
    if (!response.ok) return;
    const summary = (await response.json()) as ActivitySummary;
    applySummary(summary);
  } catch {
    // Keep what is shown.
  }
}

function closeEventSource() {
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  if (initialFetchTimer !== null) {
    window.clearTimeout(initialFetchTimer);
    initialFetchTimer = null;
  }
}

function stopFallback() {
  if (stopFallbackPoll) {
    stopFallbackPoll();
    stopFallbackPoll = null;
  }
  if (sseRetryTimer !== null) {
    window.clearTimeout(sseRetryTimer);
    sseRetryTimer = null;
  }
}

function startFallbackPolling() {
  closeEventSource();
  if (!stopFallbackPoll && activeSubscribers > 0 && isTabVisible()) {
    stopFallbackPoll = startVisiblePoll(fetchOnce, FALLBACK_POLL_MS);
  }
  if (sseRetryTimer === null && typeof EventSource !== "undefined" && activeSubscribers > 0) {
    sseRetryTimer = window.setTimeout(() => {
      sseRetryTimer = null;
      if (activeSubscribers > 0 && isTabVisible()) {
        connectLiveTransport();
      }
    }, SSE_RETRY_MS);
  }
}

function connectLiveTransport() {
  if (activeSubscribers <= 0 || !isTabVisible()) return;

  if (typeof EventSource === "undefined") {
    startFallbackPolling();
    return;
  }

  stopFallback();
  closeEventSource();
  sseFailures = 0;

  const source = new EventSource(`/api/activity/stream?limit=${HOME_ACTIVITY_LIMIT}`);
  eventSource = source;

  // Guard against any proxy delaying initial SSE flush: fall back to a one-shot fetch if still empty.
  if (!cached.activity) {
    initialFetchTimer = window.setTimeout(() => {
      initialFetchTimer = null;
      if (!cached.activity && activeSubscribers > 0 && isTabVisible()) {
        void fetchOnce();
      }
    }, INITIAL_FETCH_FALLBACK_MS);
  }

  source.addEventListener("activity", (event) => {
    if (eventSource !== source) return;
    sseFailures = 0;
    if (initialFetchTimer !== null) {
      window.clearTimeout(initialFetchTimer);
      initialFetchTimer = null;
    }
    try {
      const summary = JSON.parse((event as MessageEvent<string>).data) as ActivitySummary;
      applySummary(summary);
    } catch {
      // Ignore malformed frames.
    }
  });

  source.onerror = () => {
    if (eventSource !== source) return;
    sseFailures += 1;
    if (source.readyState === EventSource.CLOSED || sseFailures >= 2) {
      startFallbackPolling();
    }
  };
}

function disconnectAll() {
  closeEventSource();
  stopFallback();
  clearClockTimer();
}

function handleVisibilityChange() {
  if (activeSubscribers <= 0) return;
  if (isTabVisible()) {
    connectLiveTransport();
    if (cached.activity) {
      emit({ activity: cached.activity, now: Date.now(), pulseCount: cached.pulseCount });
      scheduleClockTick();
    }
  } else {
    disconnectAll();
  }
}

/**
 * Live figures from GET /api/activity/stream (SSE with automatic fallback to fast visible polling),
 * shared across header and home components and paused whenever the tab is hidden.
 */
export function useHomeActivity(): HomeActivityState {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    activeSubscribers += 1;
    if (activeSubscribers === 1) {
      document.addEventListener("visibilitychange", handleVisibilityChange);
      visibilityCleanup = () => {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      };
      if (isTabVisible()) {
        connectLiveTransport();
        scheduleClockTick();
      }
    }
    return () => {
      activeSubscribers -= 1;
      if (activeSubscribers <= 0) {
        activeSubscribers = 0;
        disconnectAll();
        visibilityCleanup?.();
        visibilityCleanup = null;
      }
    };
  }, []);

  return state;
}
