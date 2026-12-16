import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createFullPlatformServer } from '../../server.mjs';

test('contrato: identidad registra, rechaza duplicados y permite login válido', async (t) => {
  const server = createFullPlatformServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const email = `${crypto.randomUUID()}@identity.test`;
  const payload = { email, displayName: 'Identity Test', password: 'Password2026!' };
  const register = (body = payload) => fetch(`http://127.0.0.1:${port}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-lang': 'es' },
    body: JSON.stringify(body),
  });

  const created = await register();
  assert.equal(created.status, 201);
  assert.ok((await created.json()).token);
  assert.equal((await register()).status, 409);

  const invalidLogin = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'WrongPassword2026!' }),
  });
  assert.equal(invalidLogin.status, 401);

  const validLogin = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  assert.equal(validLogin.status, 200);
  assert.ok((await validLogin.json()).token);
});
