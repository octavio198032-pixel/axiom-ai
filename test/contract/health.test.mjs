import test from 'node:test';
import assert from 'node:assert/strict';
import { createFullPlatformServer } from '../../server.mjs';

test('contrato: /health devuelve status ok', async (t) => {
  const server = createFullPlatformServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}/health`);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, 'ok');
});
