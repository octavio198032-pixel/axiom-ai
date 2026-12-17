import test from 'node:test';
import assert from 'node:assert/strict';
import { AgentOrchestrator, AgentRegistry, SkillRegistry, TaskGraph, WorkflowStateMachine, buildInventoryTaskPlan } from '../../src/modules/agent-orchestration/index.mjs';

test('TaskGraph detecta ciclos y libera tareas cuando se cumplen dependencias', () => {
  const graph = new TaskGraph([{ id: 'a', status: 'completed', dependsOn: [] }, { id: 'b', status: 'pending', dependsOn: ['a'] }]);
  assert.deepEqual(graph.ready().map((task) => task.id), ['b']);
  assert.throws(() => new TaskGraph([{ id: 'a', status: 'pending', dependsOn: ['b'] }, { id: 'b', status: 'pending', dependsOn: ['a'] }]), /ciclo/);
});

test('WorkflowStateMachine rechaza transiciones inválidas y conserva evidencia', () => {
  const machine = new WorkflowStateMachine();
  machine.transition('planned', { reason: 'Plan creado' });
  machine.transition('executing', { reason: 'Listo para ejecutar' });
  assert.equal(machine.state, 'executing');
  assert.equal(machine.transitions.length, 2);
  assert.throws(() => machine.transition('delivered', { reason: 'salto' }), /inválida/);
});

test('AgentOrchestrator ejecuta plan de inventario y valida con agentes independientes', async () => {
  const executions = [];
  let validationRound = 0;
  const orchestrator = new AgentOrchestrator({
    executor: async ({ task, agent }) => { executions.push({ task: task.id, agent: agent.id }); return { artifacts: [{ path: task.id }], costUsd: 0.01 }; },
    validator: async ({ round }) => { validationRound = round; return { verdict: 'PASSED', findings: [], evidence: { checks: ['tests', 'security'] } }; },
  });
  const workflow = orchestrator.createWorkflow({ organizationId: 'org_test', goal: 'Crear aplicación de gestión de inventario' });
  const result = await orchestrator.run(workflow);
  assert.equal(result.status, 'ready_for_approval');
  assert.equal(result.tasks.list().length, 6);
  assert.equal(validationRound, 1);
  assert.equal(executions.some((entry) => entry.agent === 'independent-tester'), true);
  assert.equal(result.audit.some((event) => event.type === 'validation.completed'), true);
});

test('AgentOrchestrator repara un hallazgo automático y vuelve a validar', async () => {
  let validations = 0;
  let repairs = 0;
  const orchestrator = new AgentOrchestrator({
    executor: async () => ({ artifacts: [], costUsd: 0 }),
    validator: async () => { validations += 1; return validations === 1 ? { verdict: 'FAILED_REPAIRABLE', findings: [{ id: 'f-1', category: 'api-contract', severity: 'medium', repairability: 'automatic' }] } : { verdict: 'PASSED', findings: [] }; },
    repairer: async () => { repairs += 1; return { success: true, artifacts: [{ path: 'repair.patch' }], costUsd: 0.02 }; },
  });
  const workflow = orchestrator.createWorkflow({ organizationId: 'org_test', goal: 'Crear una API de inventario' });
  const result = await orchestrator.run(workflow);
  assert.equal(result.status, 'ready_for_approval');
  assert.equal(repairs, 1);
  assert.equal(validations, 2);
  assert.equal(result.repairAttempts, 1);
});

test('registries no permiten asignar agentes o habilidades incompatibles', () => {
  const skills = new SkillRegistry(); const agents = new AgentRegistry();
  assert.equal(skills.get('database-design').validator, 'database-validator');
  assert.throws(() => agents.assertCanRun('frontend-engineer', 'database-design'), /no tiene/);
  assert.equal(buildInventoryTaskPlan({ id: 'wf' }).length, 6);
});
