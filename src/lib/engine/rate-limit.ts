export class TokenBucketLimiter {
  private tokens: number;
  private lastRefillMs: number;

  constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number
  ) {
    this.tokens = capacity;
    this.lastRefillMs = Date.now();
  }

  tryAcquire(cost = 1): boolean {
    const now = Date.now();
    const elapsedSec = Math.max(0, (now - this.lastRefillMs) / 1000);
    this.tokens = Math.min(this.capacity, this.tokens + elapsedSec * this.refillPerSecond);
    this.lastRefillMs = now;

    if (this.tokens >= cost) {
      this.tokens -= cost;
      return true;
    }
    return false;
  }

  available(): number {
    const now = Date.now();
    const elapsedSec = Math.max(0, (now - this.lastRefillMs) / 1000);
    return Math.min(this.capacity, this.tokens + elapsedSec * this.refillPerSecond);
  }
}

export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export class CircuitBreaker {
  private state: CircuitState = "CLOSED";
  private consecutiveFailures = 0;
  private openedAtMs = 0;
  private totalFailures = 0;
  private totalSuccesses = 0;

  constructor(
    public readonly name: string,
    private readonly failureThreshold = 3,
    private readonly resetTimeoutMs = 60_000
  ) {}

  canExecute(): boolean {
    if (this.state === "CLOSED") return true;
    if (this.state === "OPEN") {
      if (Date.now() - this.openedAtMs >= this.resetTimeoutMs) {
        this.state = "HALF_OPEN";
        return true;
      }
      return false;
    }
    return true;
  }

  recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.totalSuccesses++;
    this.state = "CLOSED";
  }

  recordFailure(): void {
    this.consecutiveFailures++;
    this.totalFailures++;
    if (this.consecutiveFailures >= this.failureThreshold || this.state === "HALF_OPEN") {
      this.state = "OPEN";
      this.openedAtMs = Date.now();
    }
  }

  getSnapshot() {
    return {
      name: this.name,
      state: this.state,
      consecutiveFailures: this.consecutiveFailures,
      totalFailures: this.totalFailures,
      totalSuccesses: this.totalSuccesses,
      openedAtMs: this.openedAtMs || null,
    };
  }
}

export function computeJitteredBackoffMs(
  attempt: number,
  baseMs = 5000,
  capMs = 300_000,
  randomFn: () => number = Math.random
): number {
  const exp = Math.min(capMs, baseMs * Math.pow(2, Math.max(0, attempt - 1)));
  return Math.floor(exp * (0.5 + randomFn() * 0.5));
}

const globalBreakers = new Map<string, CircuitBreaker>();
const globalLimiters = new Map<string, TokenBucketLimiter>();

export function getCircuitBreaker(name: string): CircuitBreaker {
  let cb = globalBreakers.get(name);
  if (!cb) {
    cb = new CircuitBreaker(name, 3, 60_000);
    globalBreakers.set(name, cb);
  }
  return cb;
}

export function getRateLimiter(name: string, capacity = 5, refillPerSec = 1): TokenBucketLimiter {
  let limiter = globalLimiters.get(name);
  if (!limiter) {
    limiter = new TokenBucketLimiter(capacity, refillPerSec);
    globalLimiters.set(name, limiter);
  }
  return limiter;
}

export function getAllCircuitSnapshots() {
  const defaults = ["overpass", "hackernews", "github", "yc_oss", "sec_edgar", "live_auditor"];
  for (const name of defaults) getCircuitBreaker(name);
  return Array.from(globalBreakers.values()).map((b) => b.getSnapshot());
}
