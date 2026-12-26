/**
 * Token-bucket speed limiter supporting dynamic rate changes and cancellation.
 * A rate of 0 (or negative) means unlimited.
 */
export class TokenBucketLimiter {
  private rateBps: number;
  private tokens: number;
  private lastRefill: number;

  constructor(rateBps = 0) {
    this.rateBps = Math.max(0, rateBps);
    this.tokens = this.rateBps;
    this.lastRefill = Date.now();
  }

  public setRate(rateBps: number): void {
    this.rateBps = Math.max(0, rateBps);
    if (this.rateBps > 0 && this.tokens > this.rateBps) {
      this.tokens = this.rateBps;
    }
  }

  public getRate(): number {
    return this.rateBps;
  }

  private refill(): void {
    if (this.rateBps <= 0) return;
    const now = Date.now();
    const elapsedSec = Math.max(0, (now - this.lastRefill) / 1000);
    if (elapsedSec > 0) {
      const burstCap = Math.max(this.rateBps, 64 * 1024);
      this.tokens = Math.min(burstCap, this.tokens + elapsedSec * this.rateBps);
      this.lastRefill = now;
    }
  }

  public async consume(bytes: number, signal?: AbortSignal): Promise<void> {
    if (this.rateBps <= 0 || bytes <= 0) return;
    let remaining = bytes;
    while (remaining > 0) {
      if (signal?.aborted) return;
      this.refill();
      if (this.tokens >= remaining) {
        this.tokens -= remaining;
        return;
      }
      if (this.tokens > 0) {
        remaining -= this.tokens;
        this.tokens = 0;
      }
      const deficit = Math.min(remaining, Math.max(this.rateBps * 0.25, 4096));
      const waitMs = Math.max(10, Math.min(250, Math.ceil((deficit / this.rateBps) * 1000)));
      await sleepAbortable(waitMs, signal);
    }
  }
}

export function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
