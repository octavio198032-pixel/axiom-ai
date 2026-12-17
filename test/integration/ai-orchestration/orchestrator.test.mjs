import test from 'node:test';
import assert from 'node:assert/strict';
import { AIOrchestrator } from '../../../src/modules/ai-orchestration/application/ai-orchestrator.mjs';
import { LLMProvider, LLMProviderError } from '../../../src/modules/ai-orchestration/domain/llm-provider.mjs';

class MockProvider extends LLMProvider {
  constructor(options) { super(options); this.calls = 0; }
  estimateCost() { return { inputTokens: 10, outputTokens: 20, estimatedCostUsd: this.pricing.estimatedCostUsd }; }
  async generate() {
    this.calls += 1;
    if (this.pricing.fail) throw new LLMProviderError('temporary outage', { provider: this.id, retryable: true });
    return { provider: this.id, model: this.model, text: 'ok', usage: { inputTokens: 10, outputTokens: 2 } };
  }
}

test('AIOrchestrator selecciona por complejidad y hace fallback en error transitorio', async () => {
  const primary = new MockProvider({ id: 'openai', model: 'cheap', capabilities: ['code-analysis'], pricing: { estimatedCostUsd: 0.01, fail: true } });
  const backup = new MockProvider({ id: 'anthropic', model: 'strong', capabilities: ['code-analysis'], pricing: { estimatedCostUsd: 0.02, fail: false } });
  const orchestrator = new AIOrchestrator({
    providers: [primary, backup],
    catalog: [
      { provider: 'openai', model: 'cheap', capabilities: ['code-analysis'], quality: 80, latencyClass: 'fast', inputUsdPerMillion: 1, outputUsdPerMillion: 1 },
      { provider: 'anthropic', model: 'strong', capabilities: ['code-analysis'], quality: 90, latencyClass: 'medium', inputUsdPerMillion: 1, outputUsdPerMillion: 1 },
    ],
  });
  const result = await orchestrator.execute({ complexity: 'simple', preferredProviders: ['openai'], files: [{ path: 'src/a.js', content: 'export function a() { return 1; }' }], requiredCapabilities: ['code-analysis'] });
  assert.equal(result.provider, 'anthropic');
  assert.equal(result.routing.fallbackUsed, true);
  assert.equal(primary.calls, 1);
  assert.equal(backup.calls, 1);
});
