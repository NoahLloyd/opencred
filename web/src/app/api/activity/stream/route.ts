import { NextResponse } from "next/server";
import { activityLimit, activitySummary, type ActivitySummary } from "@/lib/activity";
import { loadEtakSeed } from "@/lib/contributions/seed";
import { loadState } from "@/lib/contributions/state";
import { isCacheableStore, storeFromEnvironment, subscribeRecordWrites } from "@/lib/contributions/store";

export const maxDuration = 300;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const STREAM_HEADERS = {
  ...CORS_HEADERS,
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

const POLL_MS = 5_000;
const HEARTBEAT_MS = 20_000;
const WRITE_DEBOUNCE_MS = 150;
const MAX_STREAM_MS = 5 * 60_000;

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * Compact signature of the live fields shown on the site so the stream only emits a new event when
 * the active count, recent checks, or top leaderboard rows actually changed.
 */
function activityFingerprint(summary: ActivitySummary): string {
  const recent = summary.recent.map((event) => `${event.id}:${event.published_grade ?? ""}`).join(",");
  const leaders = summary.leaderboard.rows
    .slice(0, 10)
    .map((row) => `${row.contributor}:${row.total}`)
    .join(",");
  return `${summary.contributors.active.last_hour}|${recent}|${leaders}`;
}

/**
 * Server-Sent Events stream for GET /api/activity. Sends the current summary right away, wakes
 * immediately on in-process contribution writes, and checks periodically for cross-process writes
 * or 1-hour active-window rollovers.
 */
export async function GET(request: Request) {
  const limit = activityLimit(new URL(request.url).searchParams.get("limit"));
  const store = storeFromEnvironment();
  const encoder = new TextEncoder();

  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let lastFingerprint: string | null = null;
      let inFlight = false;
      let rerunQueued = false;
      let writeDebounceTimer: ReturnType<typeof setTimeout> | null = null;
      let pollTimer: ReturnType<typeof setInterval> | null = null;
      let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
      let maxLifetimeTimer: ReturnType<typeof setTimeout> | null = null;
      let unsubscribeWrites: (() => void) | null = null;

      const sendRaw = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          close();
        }
      };

      const close = () => {
        if (closed) return;
        closed = true;
        if (writeDebounceTimer) clearTimeout(writeDebounceTimer);
        if (pollTimer) clearInterval(pollTimer);
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        if (maxLifetimeTimer) clearTimeout(maxLifetimeTimer);
        writeDebounceTimer = null;
        pollTimer = null;
        heartbeatTimer = null;
        maxLifetimeTimer = null;
        unsubscribeWrites?.();
        unsubscribeWrites = null;
        request.signal.removeEventListener("abort", close);
        try {
          controller.close();
        } catch {
          // Already closed by consumer.
        }
      };

      cleanup = close;

      const pushIfChanged = async (force: boolean) => {
        if (closed) return;
        if (inFlight) {
          rerunQueued = true;
          return;
        }
        inFlight = true;
        try {
          const seed = await loadEtakSeed();
          if (closed) return;
          const state = await loadState(store, seed);
          if (closed) return;
          const summary = activitySummary(state, seed, new Date(), { limit });
          const fingerprint = activityFingerprint(summary);
          if (force || fingerprint !== lastFingerprint) {
            lastFingerprint = fingerprint;
            sendRaw(`event: activity\ndata: ${JSON.stringify(summary)}\n\n`);
          }
        } catch {
          // Keep stream open on transient read failures; next tick retries.
        } finally {
          inFlight = false;
          if (rerunQueued && !closed) {
            rerunQueued = false;
            void pushIfChanged(false);
          }
        }
      };

      const scheduleWritePush = () => {
        if (closed || writeDebounceTimer) return;
        writeDebounceTimer = setTimeout(() => {
          writeDebounceTimer = null;
          void pushIfChanged(false);
        }, WRITE_DEBOUNCE_MS);
      };

      request.signal.addEventListener("abort", close);

      if (isCacheableStore(store)) {
        unsubscribeWrites = subscribeRecordWrites(store.id, "contributions/", scheduleWritePush);
      }

      sendRaw("retry: 3000\n\n");
      void pushIfChanged(true);

      pollTimer = setInterval(() => {
        void pushIfChanged(false);
      }, POLL_MS);

      heartbeatTimer = setInterval(() => {
        sendRaw(": keepalive\n\n");
      }, HEARTBEAT_MS);

      maxLifetimeTimer = setTimeout(close, MAX_STREAM_MS);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, { headers: STREAM_HEADERS });
}
