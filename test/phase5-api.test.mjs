import test from 'node:test';
import assert from 'node:assert/strict';
import { createFullPlatformServer } from '../server.mjs';

const generatedFiles = [
  { path: 'package.json', content: '{"private":true,"scripts":{"build":"vite build"}}', sha256: 'a'.repeat(64) },
  { path: 'index.html', content: '<div id="root"></div>', sha256: 'b'.repeat(64) },
];

test('API de Fase 5 genera con pipeline inyectado y nunca aplica reparación', async (t) => {
  const calls = [];
  const generationPipeline = {
    async generate(input) { calls.push(['generate', input]); return { summary: 'ok', files: generatedFiles, acceptanceCriteria: [], executionClaimed: false, model: 'test-model' }; },
    async proposeRepair(input) { calls.push(['repair', input]); return { summary: 'fix', patches: [{ path: 'src/App.jsx', content: 'export default function App(){}', reason: 'test', sha256: 'c'.repeat(64) }], applied: false, requiresHumanApproval: true }; },
  };
  const server = createFullPlatformServer({ sessionSecret: 'integration-test-secret-32-characters-minimum', generationPipeline });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const register = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `phase5-${Date.now()}@test.local`, password: 'StrongPassword2026!' }) });
  const { token } = await register.json();
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${token}` };
  const plan = await fetch(`${base}/api/engine/plan`, { method: 'POST', headers, body: JSON.stringify({ prompt: 'Crear una aplicación web de inventario', target: 'web' }) });
  const { task } = await plan.json();
  const generate = await fetch(`${base}/api/engine/tasks/${task.id}/generate-ai`, { method: 'POST', headers, body: '{}' });
  assert.equal(generate.status, 200);
  const generated = await generate.json();
  assert.equal(generated.task.state, 'generated');
  const repair = await fetch(`${base}/api/engine/tasks/${task.id}/repair-ai`, { method: 'POST', headers, body: JSON.stringify({ findings: [{ code: 'syntax_error', message: 'test' }] }) });
  assert.equal(repair.status, 200);
  const proposal = await repair.json();
  assert.equal(proposal.applied, false);
  assert.equal(proposal.requiresHumanApproval, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[0][1].task.id, task.id);
});
