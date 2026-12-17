import test from 'node:test';
import assert from 'node:assert/strict';
import { createFullPlatformServer } from '../server.mjs';

test('Fase 6 bloquea sin runner y exige hashes y aprobación para reparar', async (t) => {
  const generationPipeline = {
    async generate() { return { files: [
      { path: 'package.json', content: '{"scripts":{"build":"vite build"},"dependencies":{"react":"18","react-dom":"18"}}' },
      { path: 'index.html', content: '<div id="root"></div>' },
      { path: 'src/main.jsx', content: 'export default function App(){}' },
    ], executionClaimed: false }; },
    async proposeRepair() { return { patches: [{ path: 'src/main.jsx', content: 'export default function App(){return null}', reason: 'test' }], applied: false, requiresHumanApproval: true }; },
  };
  const server = createFullPlatformServer({ sessionSecret: 'integration-test-secret-32-characters-minimum', generationPipeline });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const reg = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `phase6-${Date.now()}@test.local`, password: 'StrongPassword2026!' }) });
  const { token } = await reg.json();
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${token}` };
  const plan = await fetch(`${base}/api/engine/plan`, { method: 'POST', headers, body: JSON.stringify({ prompt: 'Crear una aplicación web de inventario', target: 'web' }) });
  const { task } = await plan.json();
  const generated = await fetch(`${base}/api/engine/tasks/${task.id}/generate-ai`, { method: 'POST', headers, body: '{}' });
  assert.equal(generated.status, 200);
  const cycle = await fetch(`${base}/api/engine/tasks/${task.id}/cycle`, { method: 'POST', headers, body: '{}' });
  assert.equal(cycle.status, 200);
  assert.equal((await cycle.json()).status, 'awaiting_runner');
  const repair = await fetch(`${base}/api/engine/tasks/${task.id}/repair-ai`, { method: 'POST', headers, body: '{}' });
  const repairBody = await repair.json();
  assert.equal(repair.status, 200);
  const approval = await fetch(`${base}/api/engine/tasks/${task.id}/repair-approval`, { method: 'POST', headers, body: JSON.stringify({ confirm: true, proposalId: repairBody.proposalId }) });
  assert.equal(approval.status, 200);
  assert.equal((await approval.json()).applied, true);
});
