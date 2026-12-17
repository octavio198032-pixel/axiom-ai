import test from 'node:test';
import assert from 'node:assert/strict';
import { CapabilityManager } from './capability-manager.mjs';
import { DynamicAgentFactory } from '../agents/dynamic-agent-factory.mjs';

test('Capability Manager propone capacidades sin activar permisos', () => {
  const manager = new CapabilityManager();
  const proposal = manager.propose({ orgId: 'org-a', projectId: 'p1', prompt: 'Crear tienda con usuarios, pagos y publicar' });
  assert.equal(proposal.status, 'pending_review');
  assert.ok(proposal.capabilities.some((item) => item.id === 'payments' && item.approvalRequired));
  assert.ok(proposal.capabilities.every((item) => item.status === 'proposed'));
});

test('Capability Manager exige aprobación administrativa', () => {
  const manager = new CapabilityManager();
  const proposal = manager.propose({ orgId: 'org-a', prompt: 'Crear API segura' });
  assert.throws(() => manager.approve({ orgId: 'org-a', proposalId: proposal.id, actorRole: 'developer' }), /owner o admin/);
  assert.equal(manager.approve({ orgId: 'org-a', proposalId: proposal.id, actorRole: 'admin' }).status, 'approved');
});

test('fábrica crea equipo temporal con permisos mínimos y tester independiente', () => {
  const team = new DynamicAgentFactory().createTeam({ orgId: 'org-a', taskId: 'task-1', skills: [{ id: 'web-react', risk: 'low' }, { id: 'payments', risk: 'high' }], approvalsRequired: ['payments'] });
  assert.ok(team.agents.some((agent) => agent.role === 'frontend-engineer'));
  const payments = team.agents.find((agent) => agent.role === 'payments-specialist');
  assert.equal(payments.permissions.network, 'disabled');
  assert.equal(payments.approvalRequired, true);
  assert.ok(team.agents.some((agent) => agent.role === 'independent-tester'));
});
