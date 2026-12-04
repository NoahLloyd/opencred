/** What the poll needs from the browser; tests pass their own. */
export interface PollEnvironment {
  isVisible(): boolean;
  onVisibilityChange(listener: () => void): () => void;
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const browserEnvironment: PollEnvironment = {
  isVisible: () => document.visibilityState === "visible",
  onVisibilityChange: (listener) => {
    document.addEventListener("visibilitychange", listener);
    return () => document.removeEventListener("visibilitychange", listener);
  },
  now: () => Date.now(),
  setTimeout: (callback, ms) => window.setTimeout(callback, ms),
  clearTimeout: (handle) => window.clearTimeout(handle as number),
};

/**
 * Runs a task now and then every `intervalMs`, but only while the tab is visible. A hidden tab makes
 * no requests; when it becomes visible again the task runs at once if a run is overdue, otherwise
 * when the next one falls due. Returns a function that stops the poll.
 */
export function startVisiblePoll(
  task: () => Promise<void> | void,
  intervalMs: number,
  environment: PollEnvironment = browserEnvironment,
): () => void {
  let stopped = false;
  let timer: unknown = null;
  let lastRun: number | null = null;

  const cancelTimer = () => {
    if (timer !== null) environment.clearTimeout(timer);
    timer = null;
  };

  const schedule = () => {
    cancelTimer();
    if (stopped || !environment.isVisible()) return;
    const due = lastRun === null ? 0 : Math.max(0, lastRun + intervalMs - environment.now());
    timer = environment.setTimeout(async () => {
      timer = null;
      lastRun = environment.now();
      try {
        await task();
      } finally {
        schedule();
      }
    }, due);
  };

  const removeListener = environment.onVisibilityChange(schedule);
  schedule();

  return () => {
    stopped = true;
    cancelTimer();
    removeListener();
  };
}
