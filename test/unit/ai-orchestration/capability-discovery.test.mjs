import test from 'node:test';
import assert from 'node:assert/strict';
import { CapabilityDiscoveryManager } from '../../../src/modules/ai-orchestration/index.mjs';

test('CapabilityDiscoveryManager mantiene nuevas capacidades pendientes de revisión', () => {
  const manager = new CapabilityDiscoveryManager({ providerResolver: (provider) => provider === 'openai' });
  const [model, skill] = manager.discover({
    models: [{ provider: 'openai', model: 'future-model', capabilities: ['reasoning'], quality: 90 }],
    skills: [{ id: 'observability', version: '1.0.0', validator: 'observability-validator', allowedModes: ['supervised'] }],
  });
  assert.equal(model.status, 'pending_review');
  assert.equal(skill.status, 'pending_review');
  assert.equal(manager.list({ status: 'pending_review' }).length, 2);
});

test('las capacidades requieren aprobación y adaptador antes de activarse', () => {
  const manager = new CapabilityDiscoveryManager({ providerResolver: (provider) => provider === 'openai' });
  const [model] = manager.discover({ models: [{ provider: 'openai', model: 'future-model', capabilities: ['reasoning'] }] });
  assert.throws(() => manager.activate(model.id), /debe estar aprobada/);
  manager.approve(model.id, { approvedBy: 'admin-1' });
  assert.equal(manager.activate(model.id).status, 'active');

  const [unavailable] = manager.discover({ models: [{ provider: 'perplexity', model: 'search', capabilities: ['web-search'] }] });
  manager.approve(unavailable.id, { approvedBy: 'admin-1' });
  assert.throws(() => manager.activate(unavailable.id), /No existe adaptador/);
});

test('manifiestos inválidos quedan rechazados y no llegan a activación', () => {
  const manager = new CapabilityDiscoveryManager();
  const [record] = manager.discover({ skills: [{ id: 'unsafe-skill' }] });
  assert.equal(record.status, 'rejected');
  assert.ok(record.errors.length > 0);
});

test('el descubrimiento queda aislado por organización', () => {
  const manager = new CapabilityDiscoveryManager();
  const [record] = manager.discover({ organizationId: 'org-a', models: [{ provider: 'openai', model: 'private-model', capabilities: ['reasoning'] }] });
  assert.equal(manager.list({ organizationId: 'org-b' }).length, 0);
  assert.throws(() => manager.approve(record.id, { organizationId: 'org-b', approvedBy: 'admin-b' }), /no encontrada/);
});
