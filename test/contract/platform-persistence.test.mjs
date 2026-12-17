import test from 'node:test';
import assert from 'node:assert/strict';
import { createFullPlatformServer } from '../../server.mjs';
import { AgentOrchestrator } from '../../src/modules/agent-orchestration/application/agent-orchestrator.mjs';

class FakePlatformStore {
  constructor() {
    this.projects = new Map();
    this.workflows = new Map();
    this.engineTasks = new Map();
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

  async saveEngineTask(task) {
    const snapshot = structuredClone(task);
    this.engineTasks.set(`${task.orgId}:${task.id}`, snapshot);
    return snapshot;
  }

  async getEngineTask(orgId, id) {
    const task = this.engineTasks.get(`${orgId}:${id}`);
    return task ? structuredClone(task) : null;
  }
}

test('persistencia: proyectos y workflows usan el store inyectado', async (t) => {
  const platformStore = new FakePlatformStore();
  let releaseExecutor;
  let notifyExecutorStarted;
  const executorGate = new Promise((resolve) => { releaseExecutor = resolve; });
  const executorStarted = new Promise((resolve) => { notifyExecutorStarted = resolve; });
  const server = createFullPlatformServer({
    platformStore,
    pythonWorkflowPlanner: null,
    agentOrchestrator: new AgentOrchestrator({ executor: async () => {
      notifyExecutorStarted();
      await executorGate;
      return { artifacts: [] };
    } }),
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    releaseExecutor();
    return new Promise((resolve) => server.close(resolve));
  });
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

  const firstRun = fetch(`${baseUrl}/api/agent-workflows/${workflow.id}/run`, { method: 'POST', headers });
  await executorStarted;
  const concurrentRun = await fetch(`${baseUrl}/api/agent-workflows/${workflow.id}/run`, { method: 'POST', headers });
  assert.equal(concurrentRun.status, 409);
  releaseExecutor();
  const run = await firstRun;
  assert.equal(run.status, 200);
  assert.equal((await run.json()).status, 'ready_for_approval');
  assert.equal(platformStore.workflows.get(`${workflow.organizationId}:${workflow.id}`).status, 'ready_for_approval');

  const planned = await fetch(`${baseUrl}/api/engine/plan`, {
    method: 'POST', headers,
    body: JSON.stringify({ prompt: 'Crear panel web para gestionar inventario' }),
  });
  assert.equal(planned.status, 201);
  const { task } = await planned.json();
  assert.equal(platformStore.engineTasks.get(`${task.orgId}:${task.id}`).state, 'planned');
  const generated = await fetch(`${baseUrl}/api/engine/tasks/${task.id}/generate`, { method: 'POST', headers, body: '{}' });
  assert.equal(generated.status, 200);
  assert.equal(platformStore.engineTasks.get(`${task.orgId}:${task.id}`).state, 'generated');
  assert.ok(platformStore.engineTasks.get(`${task.orgId}:${task.id}`).artifacts.length > 0);
  const persistedTask = await fetch(`${baseUrl}/api/engine/tasks/${task.id}`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal((await persistedTask.json()).task.state, 'generated');
});
