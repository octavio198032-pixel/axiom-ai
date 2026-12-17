import test from 'node:test';
import assert from 'node:assert/strict';
import { RateLimiter } from '../../src/shared/security/rate-limiter.mjs';

test('RateLimiter bloquea al superar el límite y se reinicia', () => {
  let now = 1_000;
  const limiter = new RateLimiter({ limit: 2, windowMs: 1_000, now: () => now });
  assert.equal(limiter.check('client').allowed, true);
  assert.equal(limiter.check('client').allowed, true);
  const blocked = limiter.check('client');
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 1);
  now += 1_000;
  assert.equal(limiter.check('client').allowed, true);
});
