/** Time source and sleeper, injected so rate limiting and polling can be tested without waiting. */
export interface VerifierClock {
  now(): Date;
  sleep(ms: number): Promise<void>;
}

/** The real clock: wall time and setTimeout. */
export const systemClock: VerifierClock = {
  now: () => new Date(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};
