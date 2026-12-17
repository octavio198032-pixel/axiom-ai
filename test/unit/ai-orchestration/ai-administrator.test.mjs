import test from 'node:test';
import assert from 'node:assert/strict';
import { AIAdministrator } from '../../../src/modules/ai-orchestration/index.mjs';

function provider(id, model, { status = 'healthy', estimate = 0.01 } = {}) {
  return {
    metadata: () => ({ id, model, capabilities: ['code-analysis', 'generation', 'reasoning'] }),
    healthCheck: async () => ({ status, latencyMs: 12 }),
    estimateCost: async () => ({ estimatedCostUsd: estimate }),
  };
}

test('AIAdministrator descubre salud y métricas de proveedores', async () => {
  const admin = new AIAdministrator({ providers: [provider('openai', 'gpt-test')] });
  const inventory = await admin.inspect({ probe: true });
  assert.equal(inventory.providers[0].health.status, 'healthy');
  admin.recordOutcome({ provider: 'openai', model: 'gpt-test', success: true, latencyMs: 120, costUsd: 0.03 });
  const updated = await admin.inspect();
  assert.equal(updated.providers[0].metrics.successRate, 1);
  assert.equal(updated.providers[0].metrics.averageLatencyMs, 120);
});

test('AIAdministrator recomienda por calidad, salud y costo', async () => {
  const admin = new AIAdministrator({
    providers: [provider('openai', 'cheap', { estimate: 0.01 }), provider('anthropic', 'strong', { estimate: 0.15 })],
    catalog: [
      { provider: 'openai', model: 'cheap', capabilities: ['code-analysis'], quality: 88, latencyClass: 'fast', inputUsdPerMillion: 1, outputUsdPerMillion: 1 },
      { provider: 'anthropic', model: 'strong', capabilities: ['code-analysis', 'reasoning'], quality: 93, latencyClass: 'medium', inputUsdPerMillion: 1, outputUsdPerMillion: 1 },
    ],
  });
  const result = await admin.recommend({ complexity: 'high', requiredCapabilities: ['code-analysis'], maxCostUsd: 1 });
  assert.equal(result.selected.provider, 'anthropic');
  assert.equal(result.alternatives.length, 1);
});

test('AIAdministrator convierte un health check fallido en modelo no saludable', async () => {
  const admin = new AIAdministrator({ providers: [provider('google', 'gemini-test', { status: 'unhealthy' })] });
  const inventory = await admin.inspect({ probe: true });
  assert.equal(inventory.providers[0].health.status, 'unhealthy');
});
