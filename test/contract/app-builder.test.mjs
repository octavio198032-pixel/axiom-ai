import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createFullPlatformServer } from '../../server.mjs';
import { AuthTeamService, signSessionToken } from '../../services/auth/auth-team-service.mjs';

const sessionSecret = 'app-builder-contract-secret-at-least-32-chars';

async function request(baseUrl, path, { token, body, method = 'GET' } = {}) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function startServer(options) {
  const server = createFullPlatformServer({ pool: null, sessionSecret, ...options });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, baseUrl: `http://127.0.0.1:${server.address().port}` };
}

test('API Engine aplica roles, tenant y ownership a tareas', async (t) => {
  const authTeamService = new AuthTeamService({ sessionSecret });
  const { server, baseUrl } = await startServer({ authTeamService, platformStore: null });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const registration = await request(baseUrl, '/api/auth/register', {
    method: 'POST', body: { email: 'builder@example.test', displayName: 'Builder', password: 'Correct-Horse-2026!' },
  });
  assert.equal(registration.status, 201);
  const { token, user } = await registration.json();

  const plan = await request(baseUrl, '/api/engine/plan', {
    method: 'POST', token, body: { prompt: 'Crear un panel web de inventario con búsqueda' },
  });
  assert.equal(plan.status, 201);
  const { task } = await plan.json();

  const viewerToken = signSessionToken({ userId: user.id, orgId: user.orgId, orgRole: 'viewer', exp: Date.now() + 60_000 }, sessionSecret);
  assert.equal((await request(baseUrl, '/api/engine/plan', { method: 'POST', token: viewerToken, body: { prompt: 'Crear un panel de informes' } })).status, 403);
  assert.equal((await request(baseUrl, `/api/engine/tasks/${task.id}/generate`, { method: 'POST', token: viewerToken, body: {} })).status, 403);
  assert.equal((await request(baseUrl, `/api/engine/tasks/${task.id}/verify`, { method: 'POST', token: viewerToken, body: {} })).status, 403);

  const peerToken = signSessionToken({ userId: crypto.randomUUID(), orgId: user.orgId, orgRole: 'developer', exp: Date.now() + 60_000 }, sessionSecret);
  assert.equal((await request(baseUrl, `/api/engine/tasks/${task.id}`, { token: peerToken })).status, 403);
  const otherTenantToken = signSessionToken({ userId: crypto.randomUUID(), orgId: crypto.randomUUID(), orgRole: 'owner', exp: Date.now() + 60_000 }, sessionSecret);
  assert.equal((await request(baseUrl, `/api/engine/tasks/${task.id}`, { token: otherTenantToken })).status, 404);

  const sandbox = await request(baseUrl, '/api/engine/sandbox/status', { token });
  assert.equal(sandbox.status, 200);
  assert.equal((await sandbox.json()).executionEnabled, false);
  const generated = await request(baseUrl, `/api/engine/tasks/${task.id}/generate`, { method: 'POST', token, body: { name: 'Inventario seguro' } });
  assert.equal(generated.status, 200);
  assert.equal((await generated.json()).task.state, 'generated');
  assert.equal((await request(baseUrl, `/api/engine/tasks/${task.id}/generate`, { method: 'POST', token, body: {} })).status, 409);
});

test('API Engine recupera tarea y artefactos persistidos tras reiniciar el servidor', async (t) => {
  const authTeamService = new AuthTeamService({ sessionSecret });
  const projectId = crypto.randomUUID();
  const records = new Map();
  const platformStore = {
    async getOrCreateProject(orgId, project, createdBy) {
      assert.ok(orgId && createdBy);
      return { id: project.id === 'default-project' ? projectId : project.id };
    },
    async saveEngineTask(task) {
      records.set(`${task.orgId}:${task.id}`, structuredClone(task));
      return structuredClone(task);
    },
    async getEngineTask(orgId, taskId) {
      return structuredClone(records.get(`${orgId}:${taskId}`) ?? null);
    },
  };

  const first = await startServer({ authTeamService, platformStore });
  const registration = await request(first.baseUrl, '/api/auth/register', {
    method: 'POST', body: { email: 'persisted-builder@example.test', displayName: 'Builder', password: 'Correct-Horse-2026!' },
  });
  const { token } = await registration.json();
  const planned = await request(first.baseUrl, '/api/engine/plan', { method: 'POST', token, body: { prompt: 'Crear una tienda web con catálogo' } });
  assert.equal(planned.status, 201);
  const taskId = (await planned.json()).task.id;
  const generated = await request(first.baseUrl, `/api/engine/tasks/${taskId}/generate`, { method: 'POST', token, body: {} });
  assert.equal(generated.status, 200);
  await new Promise((resolve) => first.server.close(resolve));

  const second = await startServer({ authTeamService, platformStore });
  t.after(() => new Promise((resolve) => second.server.close(resolve)));
  const recoveredResponse = await request(second.baseUrl, `/api/engine/tasks/${taskId}`, { token });
  assert.equal(recoveredResponse.status, 200);
  const recovered = (await recoveredResponse.json()).task;
  assert.equal(recovered.state, 'generated');
  assert.ok(recovered.artifacts.some((artifact) => artifact.path === 'src/main.jsx'));
  assert.ok(recovered.events.some((event) => event.type === 'artifacts_attached'));
});
