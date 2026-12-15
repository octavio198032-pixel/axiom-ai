import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeWorkspace } from '../../src/modules/workspace-analysis/index.mjs';

test('integración: el módulo workspace produce grafo y conserva archivos', () => {
  const result = analyzeWorkspace([{ path: 'src/orders.mjs', content: 'export function listOrders() {}' }]);
  assert.equal(result.astGraph.nodeCount, 1);
  assert.equal(result.files[0].path, 'src/orders.mjs');
});
