import test from 'node:test';
import assert from 'node:assert/strict';
import { AgentOrchestrator, InMemoryWorkflowStore, PolicyEngine, SandboxPolicy, validateWorkflowContract } from '../../src/modules/agent-orchestration/index.mjs';

test('PolicyEngine exige aprobación para acciones protegidas y modo manual', () => {
  const policy = new PolicyEngine();
  assert.equal(policy.evaluate({ action: 'database.migrate', mode: 'automatic', riskLevel: 'high' }).allowed, false);
  assert.equal(policy.evaluate({ action: 'database.migrate', mode: 'supervised', riskLevel: 'high', approved: true }).allowed, true);
  assert.throws(() => policy.assertAllowed({ action: 'task.execute', mode: 'manual' }), /POLICY_DENIED|requiere aprobación/);
});

test('SandboxPolicy bloquea herramientas no autorizadas y red por defecto', () => {
  const sandbox = new SandboxPolicy();
  assert.throws(() => sandbox.assertTaskAllowed({ workflow: { id: 'wf-1' }, task: { id: 't-1', tools: ['shell.exec'] } }), /SANDBOX_TOOL_DENIED|herramientas/);
  assert.throws(() => sandbox.assertTaskAllowed({ workflow: { id: 'wf-1' }, task: { id: 't-1', network: 'allow' } }), /SANDBOX_NETWORK_DENIED|red/);
});

test('Workflow contract valida el workflow creado por el orquestador', () => {
  const orchestrator = new AgentOrchestrator();
  const workflow = orchestrator.createWorkflow({ organizationId: 'org-1', goal: 'Crear una API' });
  const result = validateWorkflowContract(workflow);
  assert.equal(result.passed, true);
  assert.deepEqual(result.errors, []);
});

test('InMemoryWorkflowStore conserva una instantánea serializable del workflow', async () => {
  const store = new InMemoryWorkflowStore();
  const orchestrator = new AgentOrchestrator({ workflowStore: store });
  const workflow = orchestrator.createWorkflow({ organizationId: 'org-1', goal: 'Crear una API' });
  await store.save(workflow);
  const snapshot = await store.get(workflow.id);
  assert.equal(snapshot.id, workflow.id);
  assert.equal(Array.isArray(snapshot.tasks), true);
  assert.equal(snapshot.stateMachine.state, 'draft');
});
