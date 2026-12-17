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

test('API del constructor aplica auth/RBAC/tenant/ownership y solo entrega scaffolds sin ejecución', async (t) => {
  const authTeamService = new AuthTeamService({ sessionSecret });
  let releaseWorkspace;
  let notifyWorkspaceStarted;
  const workspaceGate = new Promise((resolve) => { releaseWorkspace = resolve; });
  const workspaceStarted = new Promise((resolve) => { notifyWorkspaceStarted = resolve; });
  const server = createFullPlatformServer({
    pool: null,
    platformStore: null,
    sessionSecret,
    authTeamService,
    pythonWorkflowPlanner: null,
    sandboxAdapter: {
      status: () => ({ executionEnabled: false }),
      async prepareWorkspace({ taskId, artifacts }) {
        notifyWorkspaceStarted();
        await workspaceGate;
        return { workspaceId: `prepared-${taskId}`, taskId, artifactCount: artifacts.length, executionStarted: false };
      },
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  t.after(() => {
    releaseWorkspace();
    return new Promise((resolve) => server.close(resolve));
  });

  const registration = await request(baseUrl, '/api/auth/register', {
    method: 'POST',
    body: { email: 'builder@example.test', displayName: 'Builder', password: 'Correct-Horse-2026!' },
  });
  assert.equal(registration.status, 201);
  const { token, user } = await registration.json();
  assert.equal(user.orgRole, 'developer');

  const plannedResponse = await request(baseUrl, '/api/engine/plan', {
    method: 'POST', token,
    body: { prompt: 'Crear un panel web de inventario con búsqueda' },
  });
  assert.equal(plannedResponse.status, 201);
  const planned = await plannedResponse.json();
  const taskId = planned.task.id;
  assert.equal(planned.task.state, 'planned');
  assert.equal(planned.capabilities.llmCodeGeneration, false);
  assert.equal(planned.capabilities.codeExecution, false);

  const viewerToken = signSessionToken({ userId: crypto.randomUUID(), orgId: user.orgId, orgRole: 'viewer', exp: Date.now() + 60_000 }, sessionSecret);
  const viewerPlan = await request(baseUrl, '/api/engine/plan', { method: 'POST', token: viewerToken, body: { prompt: 'Crear un panel de informes' } });
  assert.equal(viewerPlan.status, 403);
  const viewerGenerate = await request(baseUrl, `/api/engine/tasks/${taskId}/generate`, { method: 'POST', token: viewerToken, body: {} });
  assert.equal(viewerGenerate.status, 403);

  const otherTenantToken = signSessionToken({ userId: crypto.randomUUID(), orgId: crypto.randomUUID(), orgRole: 'owner', exp: Date.now() + 60_000 }, sessionSecret);
  const crossTenantRead = await request(baseUrl, `/api/engine/tasks/${taskId}`, { token: otherTenantToken });
  assert.equal(crossTenantRead.status, 404);
  const peerToken = signSessionToken({ userId: crypto.randomUUID(), orgId: user.orgId, orgRole: 'developer', exp: Date.now() + 60_000 }, sessionSecret);
  const peerRead = await request(baseUrl, `/api/engine/tasks/${taskId}`, { token: peerToken });
  assert.equal(peerRead.status, 403);

  const sandbox = await request(baseUrl, '/api/engine/sandbox/status', { token });
  assert.equal(sandbox.status, 200);
  assert.equal((await sandbox.json()).executionEnabled, false);

  const firstGeneration = request(baseUrl, `/api/engine/tasks/${taskId}/generate`, {
    method: 'POST', token,
    body: { name: 'Inventario seguro' },
  });
  await workspaceStarted;
  const concurrentGeneration = await request(baseUrl, `/api/engine/tasks/${taskId}/generate`, { method: 'POST', token, body: {} });
  assert.equal(concurrentGeneration.status, 409);
  releaseWorkspace();
  const generatedResponse = await firstGeneration;
  assert.equal(generatedResponse.status, 200);
  const generated = await generatedResponse.json();
  assert.equal(generated.executionEnabled, false);
  assert.equal(generated.task.state, 'generated');
  assert.ok(generated.task.artifacts.some((file) => file.path === 'src/App.tsx'));
  const context = generated.task.artifacts.find((file) => file.path === 'src/generated-context.ts').content;
  const app = generated.task.artifacts.find((file) => file.path === 'src/App.tsx').content;
  assert.match(context, /Crear un panel web de inventario/);
  assert.match(app, /\{ORIGINAL_PROMPT\}/);
  assert.doesNotMatch(app, /Crear un panel web de inventario/);
  const repeatedGeneration = await request(baseUrl, `/api/engine/tasks/${taskId}/generate`, { method: 'POST', token, body: {} });
  assert.equal(repeatedGeneration.status, 409);
  const taskAfterRejectedRegeneration = await request(baseUrl, `/api/engine/tasks/${taskId}`, { token });
  assert.equal((await taskAfterRejectedRegeneration.json()).task.state, 'generated');

  const mobilePlanResponse = await request(baseUrl, '/api/engine/plan', {
    method: 'POST', token,
    body: { target: 'mobile', prompt: 'Crear una aplicación móvil para pedidos' },
  });
  assert.equal(mobilePlanResponse.status, 201);
  const mobileTask = (await mobilePlanResponse.json()).task;
  const mobileGenerate = await request(baseUrl, `/api/engine/tasks/${mobileTask.id}/generate`, { method: 'POST', token, body: {} });
  assert.equal(mobileGenerate.status, 501);

  const workflowResponse = await request(baseUrl, '/api/agent-workflows', {
    method: 'POST', token,
    body: { goal: 'Analizar un cambio de prueba', projectId: 'default-project' },
  });
  assert.equal(workflowResponse.status, 201);
  const workflow = await workflowResponse.json();
  const viewerRun = await request(baseUrl, `/api/agent-workflows/${workflow.id}/run`, { method: 'POST', token: viewerToken, body: {} });
  assert.equal(viewerRun.status, 403);
});

test('un fallo de preparación deja failed recuperable y permite reintentar el scaffold', async (t) => {
  const authTeamService = new AuthTeamService({ sessionSecret });
  let preparationAttempts = 0;
  const server = createFullPlatformServer({
    pool: null,
    platformStore: null,
    sessionSecret,
    authTeamService,
    pythonWorkflowPlanner: null,
    sandboxAdapter: {
      status: () => ({ executionEnabled: false }),
      async prepareWorkspace({ taskId, artifacts }) {
        preparationAttempts += 1;
        if (preparationAttempts === 1) throw new Error('synthetic preparation failure');
        return { workspaceId: `prepared-${taskId}`, artifactCount: artifacts.length, executionStarted: false };
      },
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const registration = await request(baseUrl, '/api/auth/register', {
    method: 'POST',
    body: { email: 'builder-retry@example.test', displayName: 'Retry Builder', password: 'Correct-Horse-2026!' },
  });
  const { token } = await registration.json();
  const plan = await request(baseUrl, '/api/engine/plan', { method: 'POST', token, body: { prompt: 'Crear un scaffold reintentable' } });
  const taskId = (await plan.json()).task.id;

  const failed = await request(baseUrl, `/api/engine/tasks/${taskId}/generate`, { method: 'POST', token, body: {} });
  assert.equal(failed.status, 500);
  const afterFailure = await request(baseUrl, `/api/engine/tasks/${taskId}`, { token });
  assert.equal((await afterFailure.json()).task.state, 'failed');

  const retried = await request(baseUrl, `/api/engine/tasks/${taskId}/generate`, { method: 'POST', token, body: {} });
  assert.equal(retried.status, 200);
  assert.equal((await retried.json()).task.state, 'generated');
  assert.equal(preparationAttempts, 2);
});
