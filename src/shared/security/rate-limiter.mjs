export class RateLimiter {
  constructor({ limit = 60, windowMs = 60_000, now = () => Date.now() } = {}) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
    this.buckets = new Map();
  }

  check(key) {
    const currentTime = this.now();
    const current = this.buckets.get(key);
    if (!current || current.resetAt <= currentTime) {
      const next = { count: 1, resetAt: currentTime + this.windowMs };
      this.buckets.set(key, next);
      return { allowed: true, remaining: Math.max(0, this.limit - 1), retryAfterSeconds: 0 };
    }

    if (current.count >= this.limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - currentTime) / 1000)),
      };
    }

    current.count += 1;
    return { allowed: true, remaining: Math.max(0, this.limit - current.count), retryAfterSeconds: 0 };
  }
}
