import test from 'node:test';
import assert from 'node:assert/strict';
import { createFullPlatformServer } from '../server.mjs';

test('API ofrece preview segura y plan de reparación tras generar scaffold', async t => {
  const server = createFullPlatformServer({ sessionSecret: 'integration-test-secret-32-characters-minimum' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const reg = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `phase4-${Date.now()}-${Math.random().toString(36).slice(2)}@test.local`, password: 'StrongPassword2026!' }) });
  const { token } = await reg.json();
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${token}` };
  const planRes = await fetch(`${base}/api/engine/plan`, { method: 'POST', headers, body: JSON.stringify({ prompt: 'Crear una aplicación web de gestión de clientes', target: 'web' }) });
  const { task } = await planRes.json();
  const gen = await fetch(`${base}/api/engine/tasks/${task.id}/generate`, { method: 'POST', headers, body: JSON.stringify({ name: 'CRM Demo' }) });
  assert.equal(gen.status, 200);
  const previewRes = await fetch(`${base}/api/engine/tasks/${task.id}/preview`, { headers });
  assert.equal(previewRes.status, 200);
  const { preview } = await previewRes.json();
  assert.equal(preview.interactive, false);
  assert.match(preview.html, /Vista previa estática/);
  const repairRes = await fetch(`${base}/api/engine/tasks/${task.id}/repair-plan`, { method: 'POST', headers, body: '{}' });
  assert.equal(repairRes.status, 200);
  const { repairPlan } = await repairRes.json();
  assert.equal(repairPlan.codeModified, false);
});
