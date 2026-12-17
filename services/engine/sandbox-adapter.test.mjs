import test from 'node:test';
import assert from 'node:assert/strict';
import { SandboxAdapter } from './sandbox-adapter.mjs';

const artifacts = [
  { path: 'package.json', content: JSON.stringify({ scripts: { build: 'vite build', test: 'vitest run' }, dependencies: {} }) },
  { path: 'index.html', content: '<div id="root"></div>' },
];

test('SandboxAdapter permanece cerrado si no hay imagen Docker', async () => {
  const adapter = new SandboxAdapter({ image: null });
  assert.equal(adapter.status().executionEnabled, false);
  const result = await adapter.execute({ taskId: 't1', artifacts });
  assert.equal(result.status, 'runner_unavailable');
  assert.equal(result.buildExecuted, false);
});

test('SandboxAdapter valida artefactos antes de delegar al executor aislado', async () => {
  let called = false;
  const adapter = new SandboxAdapter({ executor: async ({ manifest, limits }) => { called = true; return { status: 'passed', passed: true, buildExecuted: true, testsExecuted: true, manifest, limits }; } });
  const result = await adapter.execute({ taskId: 't2', artifacts });
  assert.equal(called, true);
  assert.equal(result.passed, true);
  assert.equal(result.manifest.length, 2);
  await assert.rejects(() => adapter.execute({ taskId: 't3', artifacts: [{ path: '../escape', content: 'x' }] }), /Artefacto inválido/);
  await assert.rejects(() => adapter.execute({ taskId: 't4', artifacts: [{ path: 'x', content: 'x' }, { path: 'x', content: 'y' }] }), /Artefacto inválido/);
});
