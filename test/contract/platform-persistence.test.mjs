import test from 'node:test';
import assert from 'node:assert/strict';
import { createFullPlatformServer } from '../../server.mjs';

class FakePlatformStore {
  constructor() {
    this.projects = new Map();
    this.workflows = new Map();
  }

  async getOrCreateProject(orgId, project = {}, owner = null) {
    const id = project.id === 'default-project' ? `project-${orgId}` : (project.id ?? `project-${orgId}`);
    const value = { id, orgId, name: project.name ?? 'AXIOM Core Workspace', owner, status: 'active', riskLevel: 'low', criticalFindings: 0, pipelineStatus: 'not_configured' };
    this.projects.set(`${orgId}:${id}`, value);
    return value;
  }

  async listProjects(orgId) {
    return [...this.projects.values()].filter((project) => project.orgId === orgId);
  }

  async createOrUpdateWorkflow(workflow) {
    const snapshot = {
      ...workflow,
      organizationId: workflow.organizationId,
      tasks: workflow.tasks?.list?.() ?? workflow.tasks,
      stateMachine: workflow.stateMachine ? { state: workflow.stateMachine.state, transitions: workflow.stateMachine.transitions } : workflow.stateMachine,
    };
    this.workflows.set(`${workflow.organizationId}:${workflow.id}`, snapshot);
    return snapshot;
  }

  async getWorkflow(orgId, id) {
    return this.workflows.get(`${orgId}:${id}`) ?? null;
  }
}

test('persistencia: proyectos y workflows usan el store inyectado', async (t) => {
  const platformStore = new FakePlatformStore();
  const aiOrchestrator = { providers: [], catalog: [], execute: async () => ({ text: 'deterministic-test-result', artifacts: [], usage: { estimatedCostUsd: 0 } }) };
  const server = createFullPlatformServer({ platformStore, aiOrchestrator });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const register = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `persist-${Date.now()}@test.local`, password: 'Password2026!', displayName: 'Persist User' }),
  });
  const { token } = await register.json();
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  const projectResponse = await fetch(`${baseUrl}/api/projects`, { headers });
  assert.equal(projectResponse.status, 200);
  assert.equal((await projectResponse.json()).projects.length, 1);
  assert.equal(platformStore.projects.size, 1);

  const create = await fetch(`${baseUrl}/api/agent-workflows`, {
    method: 'POST', headers,
    body: JSON.stringify({ goal: 'Crear aplicación de gestión de inventario', mode: 'automatic' }),
  });
  assert.equal(create.status, 201);
  const workflow = await create.json();
  assert.equal(platformStore.workflows.size, 1);

  const read = await fetch(`${baseUrl}/api/agent-workflows/${workflow.id}`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(read.status, 200);
  const persistedRead = await read.json();
  assert.equal(persistedRead.organizationId, workflow.organizationId);

  const run = await fetch(`${baseUrl}/api/agent-workflows/${workflow.id}/run`, { method: 'POST', headers });
  assert.equal(run.status, 200);
  assert.equal((await run.json()).status, 'ready_for_approval');
  assert.equal(platformStore.workflows.get(`${workflow.organizationId}:${workflow.id}`).status, 'ready_for_approval');
});
