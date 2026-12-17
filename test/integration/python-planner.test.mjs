import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { createPythonWorkflowPlanner } from '../../services/analysis/python-workflow-planner.mjs';
import { AgentOrchestrator } from '../../src/modules/agent-orchestration/index.mjs';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function reservePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

test('planificador Python real entrega tareas que el orquestador JS valida', async (t) => {
  const port = await reservePort();
  const python = spawn(process.env.PYTHON ?? 'python3', [
    '-m', 'uvicorn', 'services.python_orchestrator.app:app',
    '--host', '127.0.0.1', '--port', String(port), '--log-level', 'error',
  ], { cwd: process.cwd(), stdio: 'ignore' });
  t.after(() => { if (!python.killed) python.kill('SIGTERM'); });

  const baseUrl = `http://127.0.0.1:${port}`;
  let healthy = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (python.exitCode !== null) throw new Error(`Python planner exited early with ${python.exitCode}`);
    try {
      const response = await fetch(`${baseUrl}/health`);
      if (response.ok) { healthy = true; break; }
    } catch { /* service still starting */ }
    await wait(100);
  }
  assert.equal(healthy, true, 'Python planner did not become healthy');

  const workflowId = '00000000-0000-4000-8000-000000000001';
  const planner = createPythonWorkflowPlanner({ baseUrl, timeoutMs: 3_000 });
  const tasks = await planner({ workflowId, goal: 'Crear aplicación de inventario', mode: 'automatic', maxTasks: 8 });
  const workflow = new AgentOrchestrator().createWorkflow({
    organizationId: 'org-test', workflowId, goal: 'Crear aplicación de inventario', plannedTasks: tasks,
  });
  assert.equal(workflow.tasks.list().length, 6);
  assert.equal(workflow.tasks.list().find((task) => task.id.endsWith(':database')).agentId, 'database-specialist');
  assert.equal(workflow.tasks.list().find((task) => task.id.endsWith(':testing')).dependsOn.length, 2);
});
