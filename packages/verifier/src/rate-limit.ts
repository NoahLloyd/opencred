import { systemClock, type VerifierClock } from "./clock.js";

/** Default minimum gap between two requests to the same host. */
export const DEFAULT_HOST_INTERVAL_MS = 1_000;

const PRUNE_THRESHOLD = 1_000;

/**
 * Per-host rate limiter: requests to one host start at least `intervalMs` apart, in the order they
 * asked. Slots are reserved synchronously, so concurrent callers never share one. Hosts are compared
 * case-insensitively.
 */
export class HostRateLimiter {
  readonly intervalMs: number;
  private readonly clock: VerifierClock;
  private readonly nextSlot = new Map<string, number>();

  constructor(options: { intervalMs?: number; clock?: VerifierClock } = {}) {
    this.intervalMs = options.intervalMs ?? DEFAULT_HOST_INTERVAL_MS;
    this.clock = options.clock ?? systemClock;
  }

  /** Waits until a request to `host` may start, and reserves that slot. */
  async acquire(host: string): Promise<void> {
    const key = host.toLowerCase();
    const now = this.clock.now().getTime();
    if (this.nextSlot.size > PRUNE_THRESHOLD) {
      for (const [h, slot] of this.nextSlot) if (slot <= now) this.nextSlot.delete(h);
    }
    const slot = Math.max(now, this.nextSlot.get(key) ?? now);
    this.nextSlot.set(key, slot + this.intervalMs);
    if (slot > now) await this.clock.sleep(slot - now);
  }
}
