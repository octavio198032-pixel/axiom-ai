import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeComplexity } from '../../../src/modules/ai-orchestration/domain/complexity-analyzer.mjs';
import { selectCandidate } from '../../../src/modules/ai-orchestration/domain/routing-policy.mjs';

test('analyzeComplexity clasifica código simple y sensible', () => {
  assert.equal(analyzeComplexity([{ path: 'a.js', content: 'const x = 1;' }]).level, 'simple');
  assert.equal(analyzeComplexity([{ path: 'a.js', content: 'const token = "secret";\nif (token) await run();' }]).level, 'critical');
});

test('selectCandidate prioriza calidad para tareas complejas', () => {
  const result = selectCandidate([
    { provider: 'openai', model: 'cheap', capabilities: ['code-analysis'], quality: 70, latencyClass: 'fast', estimatedCost: 0.01, health: { status: 'healthy' } },
    { provider: 'anthropic', model: 'strong', capabilities: ['code-analysis', 'reasoning'], quality: 93, latencyClass: 'medium', estimatedCost: 0.20, health: { status: 'healthy' } },
  ], { complexity: 'high', requiredCapabilities: ['code-analysis'] });
  assert.equal(result.candidate.provider, 'anthropic');
});

test('selectCandidate rechaza opciones fuera del presupuesto', () => {
  assert.throws(() => selectCandidate([
    { provider: 'openai', model: 'expensive', capabilities: ['generation'], quality: 90, estimatedCostUsd: 2, health: { status: 'healthy' } },
  ], { complexity: 'medium', maxCostUsd: 1 }), /No hay un modelo compatible/);
});
