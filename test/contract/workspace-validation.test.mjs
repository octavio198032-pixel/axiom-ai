import test from 'node:test';
import assert from 'node:assert/strict';
import { createFullPlatformServer } from '../../server.mjs';
const UNIQ = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

test('contrato: analyze rechaza files que no sea un arreglo', async (t) => {
  const server = createFullPlatformServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const register = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `validation-${UNIQ}@test.local`, password: 'Password2026!', displayName: 'Validation' }),
  });
  const { token } = await register.json();
  const response = await fetch(`http://127.0.0.1:${port}/api/workspace/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ files: { path: 'invalid' } }),
  });
  assert.equal(response.status, 422);
});
