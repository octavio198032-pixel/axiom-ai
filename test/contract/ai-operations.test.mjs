import test from 'node:test';
import assert from 'node:assert/strict';
import { createFullPlatformServer } from '../../server.mjs';
const UNIQ = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

function mockOrchestrator() {
  return {
    async execute(request) {
      return {
        operationId: request.operationId,
        provider: 'openai',
        model: 'gpt-test',
        text: 'resultado simulado',
        usage: { inputTokens: 10, outputTokens: 5, estimatedCostUsd: 0.01 },
        routing: { selectionMode: 'automatic', complexity: 'simple', fallbackUsed: false },
      };
    },
  };
}

test('contrato: crea y consulta una operación AI autenticada', async (t) => {
  const server = createFullPlatformServer({ aiOrchestrator: mockOrchestrator() });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const register = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `ai-operation-${UNIQ}@test.local`, password: 'Password2026!', displayName: 'AI User' }),
  });
  const { token } = await register.json();
  const response = await fetch(`${baseUrl}/api/ai/operations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ task: 'analyze_code', files: [{ path: 'src/a.js', content: 'export const a = 1;' }] }),
  });
  assert.equal(response.status, 200);
  const operation = await response.json();
  assert.equal(operation.status, 'completed');
  assert.equal(operation.provider, 'openai');
  assert.equal(operation.usage.estimatedCostUsd, 0.01);

  const read = await fetch(`${baseUrl}/api/ai/operations/${operation.operationId}`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(read.status, 200);
  assert.equal((await read.json()).operationId, operation.operationId);

  const usageResponse = await fetch(`${baseUrl}/api/ai/usage`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(usageResponse.status, 200);
  const usage = await usageResponse.json();
  assert.equal(usage.requests, 1);
  assert.equal(usage.totalTokens, 15);
  assert.equal(usage.estimatedCostUsd, 0.01);
  assert.equal(usage.byProvider.openai.requests, 1);
});

test('contrato: AI rechaza petición sin mensajes ni archivos', async (t) => {
  const server = createFullPlatformServer({ aiOrchestrator: mockOrchestrator() });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const register = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `ai-invalid-${UNIQ}@test.local`, password: 'Password2026!', displayName: 'AI User' }),
  });
  const { token } = await register.json();
  const response = await fetch(`http://127.0.0.1:${port}/api/ai/operations`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: '{}',
  });
  assert.equal(response.status, 422);
});

test('contrato: organización obtiene presupuesto, proyectos, alertas y onboarding', async (t) => {
  const server = createFullPlatformServer({ aiOrchestrator: mockOrchestrator() });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const register = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `platform-controls-${UNIQ}@test.local`, password: 'Password2026!', displayName: 'Platform Admin' }),
  });
  const { token } = await register.json();
  const headers = { Authorization: `Bearer ${token}` };
  const budget = await fetch(`${baseUrl}/api/ai/budget`, { headers });
  assert.equal(budget.status, 200);
  assert.equal((await budget.json()).monthlyBudgetUsd, 250);
  const project = await fetch(`${baseUrl}/api/projects`, { headers });
  assert.equal(project.status, 200);
  assert.equal((await project.json()).projects.length, 1);
  const notifications = await fetch(`${baseUrl}/api/notifications`, { headers });
  assert.equal(notifications.status, 200);
  const onboarding = await fetch(`${baseUrl}/api/onboarding`, { headers });
  assert.equal(onboarding.status, 200);
  assert.equal((await onboarding.json()).next, 'run_first_audit');
});

test('contrato: workspace assist envía contexto al Gateway y devuelve routing', async (t) => {
  let received;
  const orchestrator = {
    async execute(request) {
      received = request;
      return { operationId: request.operationId, provider: 'anthropic', model: 'claude-test', text: 'revisión simulada', usage: { inputTokens: 21, outputTokens: 9, estimatedCostUsd: 0.02 }, routing: { selectionMode: 'automatic', complexity: 'medium', fallbackUsed: true, selectedProvider: 'anthropic' } };
    },
  };
  const server = createFullPlatformServer({ aiOrchestrator: orchestrator });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const register = await fetch(`${baseUrl}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `workspace-assist-${UNIQ}@test.local`, password: 'Password2026!', displayName: 'Workspace User' }) });
  const { token } = await register.json();
  const response = await fetch(`${baseUrl}/api/workspace/assist`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'review_security', projectId: 'secure-project', files: [{ path: 'src/service.js', content: 'export const value = 1;' }], ast: { nodeCount: 4 }, sast: { findings: [{ rule: 'demo' }] } }) });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.action, 'review_security');
  assert.equal(result.provider, 'anthropic');
  assert.equal(result.routing.fallbackUsed, true);
  assert.equal(received.files[0].path, 'src/service.js');
  assert.match(received.prompt, /review_security/);
  assert.match(received.prompt, /nodeCount/);
});

test('contrato: workspace assist rechaza acciones desconocidas', async (t) => {
  const server = createFullPlatformServer({ aiOrchestrator: mockOrchestrator() });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const register = await fetch(`http://127.0.0.1:${port}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `workspace-invalid-${UNIQ}@test.local`, password: 'Password2026!', displayName: 'Workspace User' }) });
  const { token } = await register.json();
  const response = await fetch(`http://127.0.0.1:${port}/api/workspace/assist`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'delete_everything', files: [{ path: 'src/a.js', content: 'export const a = 1;' }] }) });
  assert.equal(response.status, 422);
});

test('contrato: crea, ejecuta y consulta un workflow multiagente', async (t) => {
  const server = createFullPlatformServer({ aiOrchestrator: mockOrchestrator() });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const register = await fetch(`${baseUrl}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `agent-workflow-${UNIQ}@test.local`, password: 'Password2026!', displayName: 'Agent User' }) });
  const { token } = await register.json();
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const create = await fetch(`${baseUrl}/api/agent-workflows`, { method: 'POST', headers, body: JSON.stringify({ goal: 'Crear aplicación de gestión de inventario', mode: 'automatic' }) });
  assert.equal(create.status, 201);
  const planned = await create.json();
  assert.equal(planned.tasks.length, 6);
  assert.equal(planned.status, 'draft');
  const run = await fetch(`${baseUrl}/api/agent-workflows/${planned.id}/run`, { method: 'POST', headers });
  assert.equal(run.status, 200);
  const completed = await run.json();
  assert.equal(completed.status, 'ready_for_approval');
  assert.equal(completed.stateMachine.transitions.some((transition) => transition.to === 'validating'), true);
  const read = await fetch(`${baseUrl}/api/agent-workflows/${planned.id}`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(read.status, 200);
  assert.equal((await read.json()).organizationId, planned.organizationId);
});
