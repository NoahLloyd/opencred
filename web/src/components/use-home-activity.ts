"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { ActivitySummary } from "@/lib/activity";
import { HOME_ACTIVITY_LIMIT, homeActivityFrom, type HomeActivity } from "@/lib/home-activity";
import { startVisiblePoll } from "@/components/visible-poll";

const REFRESH_MS = 30_000;

interface HomeActivityState {
  activity: HomeActivity | null;
  now: number;
}

const SERVER_SNAPSHOT: HomeActivityState = { activity: null, now: 0 };

let cached: HomeActivityState = SERVER_SNAPSHOT;
const listeners = new Set<() => void>();
let activeSubscribers = 0;
let stopPoll: (() => void) | null = null;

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

async function fetchOnce() {
  try {
    const response = await fetch("/api/activity?limit=" + HOME_ACTIVITY_LIMIT, {
      cache: "no-store",
    });
    if (!response.ok) return;
    const summary = (await response.json()) as ActivitySummary;
    emit({ activity: homeActivityFrom(summary), now: Date.now() });
  } catch {
    // Keep what is shown.
  }
}

/**
 * Live figures from GET /api/activity, shared across header and home components and refreshed
 * while the tab is visible.
 */
export function useHomeActivity(): HomeActivityState {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    activeSubscribers += 1;
    if (activeSubscribers === 1 && !stopPoll) {
      stopPoll = startVisiblePoll(fetchOnce, REFRESH_MS);
    }
    return () => {
      activeSubscribers -= 1;
      if (activeSubscribers <= 0 && stopPoll) {
        stopPoll();
        stopPoll = null;
        activeSubscribers = 0;
      }
    };
  }, []);

  return state;
}
