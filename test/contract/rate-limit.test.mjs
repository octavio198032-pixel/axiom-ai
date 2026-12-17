import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createFullPlatformServer } from '../../server.mjs';
import { RateLimiter } from '../../src/shared/security/rate-limiter.mjs';

test('contrato: registro limitado devuelve 429 y Retry-After', async (t) => {
  const server = createFullPlatformServer({
    authRateLimiter: new RateLimiter({ limit: 1, windowMs: 60_000 }),
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const register = () => fetch(`http://127.0.0.1:${port}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${crypto.randomUUID()}@test.local`, password: 'Password2026!' }),
  });

  assert.equal((await register()).status, 201);
  const blocked = await register();
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
});
