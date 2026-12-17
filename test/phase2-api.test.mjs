import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createFullPlatformServer } from '../server.mjs';

test('API Fase 2 planifica, genera y verifica sin simular ejecución', async (t) => {
  const server = createFullPlatformServer({ sessionSecret: 'phase2-api-test-secret-with-at-least-32-chars' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const email = `phase2-${crypto.randomUUID()}@test.local`;
  const register = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'StrongPassword2026!' }) });
  assert.equal(register.status, 201);
  const { token } = await register.json();
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${token}` };
  const planResponse = await fetch(`${base}/api/engine/plan`, { method: 'POST', headers, body: JSON.stringify({ prompt: 'Crear un dashboard web con reportes', target: 'web' }) });
  assert.equal(planResponse.status, 201);
  const planned = await planResponse.json();
  assert.ok(planned.task.capabilityPlan);
  const generateResponse = await fetch(`${base}/api/engine/tasks/${planned.task.id}/generate`, { method: 'POST', headers, body: JSON.stringify({ name: 'Dashboard' }) });
  assert.equal(generateResponse.status, 200);
  const generated = await generateResponse.json();
  assert.equal(generated.executionEnabled, false);
  const verifyResponse = await fetch(`${base}/api/engine/tasks/${planned.task.id}/verify`, { method: 'POST', headers, body: '{}' });
  assert.equal(verifyResponse.status, 200);
  const verified = await verifyResponse.json();
  assert.equal(verified.task.state, 'preflight_passed');
  assert.equal(verified.verification.evidence.buildExecuted, false);
});
