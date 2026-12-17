import test from 'node:test';
import assert from 'node:assert/strict';
import { RepairAdvisor } from './repair-advisor.mjs';

test('repair advisor propone acciones sin modificar código ni fingir LLM', () => {
  const task = { id: 't1', verification: { findings: [{ code: 'secret_detected', severity: 'high', message: 'Secret found' }] }, execution: { passed: false, status: 'failed', logs: 'build failed' } };
  const plan = new RepairAdvisor().createPlan({ task });
  assert.equal(plan.items.length, 2);
  assert.equal(plan.codeModified, false);
  assert.equal(plan.llmRepairConnected, false);
  assert.match(plan.items[0].action, /rotarlo/);
});
