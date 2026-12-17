import test from 'node:test';
import assert from 'node:assert/strict';
import { createFullPlatformServer } from '../server.mjs';
import { AuthTeamService } from '../services/auth/auth-team-service.mjs';
import crypto from 'node:crypto';
import { ensureOrg, ensureUsers } from './helpers/db.mjs';

test('Fase 6 bloquea sin runner y exige hashes y aprobación para reparar', async (t) => {
  const generationPipeline = {
    async generate() { return { files: [
      { path: 'package.json', content: '{"scripts":{"build":"vite build"},"dependencies":{"react":"18","react-dom":"18"}}' },
      { path: 'index.html', content: '<div id="root"></div>' },
      { path: 'src/main.jsx', content: 'export default function App(){}' },
    ], executionClaimed: false }; },
    async proposeRepair() { return { patches: [{ path: 'src/main.jsx', content: 'export default function App(){return null}', reason: 'test' }], applied: false, requiresHumanApproval: true }; },
  };
  const orgId = crypto.randomUUID();
  await ensureOrg(orgId);
  const authTeamService = new AuthTeamService({ sessionSecret: 'integration-test-secret-32-characters-minimum', seedUsers: [
    { id: crypto.randomUUID(), email: 'owner@phase6.test', password: 'OwnerPassword2026!', orgId, orgRole: 'owner' },
    { id: crypto.randomUUID(), email: 'reviewer@phase6.test', password: 'ReviewerPassword2026!', orgId, orgRole: 'reviewer' },
  ] });
  await ensureUsers([...authTeamService.usersById.values()]);
  const server = createFullPlatformServer({ sessionSecret: 'integration-test-secret-32-characters-minimum', generationPipeline, authTeamService });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email, password) => (await (await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()).token;
  const token = await login('owner@phase6.test', 'OwnerPassword2026!');
  const reviewerToken = await login('reviewer@phase6.test', 'ReviewerPassword2026!');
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
  // El creador de la tarea no puede aprobar su propia reparación (separación de funciones).
  const selfApproval = await fetch(`${base}/api/engine/tasks/${task.id}/repair-approval`, { method: 'POST', headers, body: JSON.stringify({ confirm: true, proposalId: repairBody.proposalId }) });
  assert.equal(selfApproval.status, 403);
  // Un reviewer independiente sí puede.
  const approval = await fetch(`${base}/api/engine/tasks/${task.id}/repair-approval`, { method: 'POST', headers: { ...headers, authorization: `Bearer ${reviewerToken}` }, body: JSON.stringify({ confirm: true, proposalId: repairBody.proposalId }) });
  assert.equal(approval.status, 200);
  assert.equal((await approval.json()).applied, true);
});
