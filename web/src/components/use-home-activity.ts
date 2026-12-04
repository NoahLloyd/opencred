"use client";

import { useEffect, useState } from "react";
import type { ActivitySummary } from "@/lib/activity";
import { HOME_ACTIVITY_LIMIT, homeActivityFrom, type HomeActivity } from "@/lib/home-activity";
import { startVisiblePoll } from "@/components/visible-poll";

/** The route lets caches hold an answer for 30 seconds, so a page is at most 90 seconds behind. */
const REFRESH_MS = 60_000;

/**
 * The home page's real figures from GET /api/activity, read in the browser and refreshed while the
 * tab is visible. Null until the first answer, and for as long as the record holds too little
 * activity to show (HOME_ACTIVITY_SWITCH); the caller keeps its illustrations meanwhile. `now` is
 * the time of the latest refresh, for row ages.
 */
export function useHomeActivity(): { activity: HomeActivity | null; now: number } {
  const [state, setState] = useState<{ activity: HomeActivity | null; now: number }>({ activity: null, now: 0 });

  useEffect(() => {
    let cancelled = false;
    const stop = startVisiblePoll(async () => {
      try {
        const response = await fetch("/api/activity?limit=" + HOME_ACTIVITY_LIMIT);
        if (!response.ok) return;
        const summary = (await response.json()) as ActivitySummary;
        if (!cancelled) setState({ activity: homeActivityFrom(summary), now: Date.now() });
      } catch {
        // Keep what is shown.
      }
    }, REFRESH_MS);
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  return state;
}
