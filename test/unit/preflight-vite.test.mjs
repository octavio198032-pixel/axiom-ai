import test from 'node:test';
import assert from 'node:assert/strict';
import { PreflightVerificationEngine } from '../../services/verification/verification-engine.mjs';
import { generateWebScaffold } from '../../services/engine/task-engine.mjs';

const engine = new PreflightVerificationEngine();

test('preflight: el scaffold determinista incluye vite.config y pasa', () => {
  const artifacts = generateWebScaffold({ name: 'cafe', prompt: 'landing de cafe' });
  assert.ok(artifacts.some((a) => a.path === 'vite.config.js'));
  const report = engine.evaluate({ artifacts, target: 'web' });
  assert.equal(report.passed, true, JSON.stringify(report.findings));
});

test('preflight: JSX sin vite.config con plugin-react queda en review_required', () => {
  const artifacts = generateWebScaffold({ name: 'cafe', prompt: 'landing de cafe' }).filter((a) => a.path !== 'vite.config.js');
  const report = engine.evaluate({ artifacts, target: 'web' });
  assert.equal(report.passed, false);
  assert.equal(report.status, 'review_required');
  assert.ok(report.findings.some((f) => f.id === 'missing-vite-react-config'));
});

test('preflight: acepta un proyecto TypeScript con src/main.tsx y tsconfig', () => {
  const artifacts = generateWebScaffold({ name: 'ts', prompt: 'landing en typescript' }).map((a) => a.path === 'src/main.jsx' ? { ...a, path: 'src/main.tsx' } : a).concat([{ path: 'tsconfig.json', content: '{"compilerOptions":{"jsx":"react-jsx"}}' }]);
  const report = engine.evaluate({ artifacts, target: 'web' });
  assert.equal(report.passed, true, JSON.stringify(report.findings));
});

test('preflight: un .jsx sin sintaxis JSX no exige vite.config', () => {
  const artifacts = generateWebScaffold({ name: 'x', prompt: 'landing simple' }).filter((a) => a.path !== 'vite.config.js')
    .map((a) => a.path === 'src/main.jsx' ? { ...a, content: 'console.log("sin jsx");' } : a);
  const report = engine.evaluate({ artifacts, target: 'web' });
  assert.equal(report.passed, true, JSON.stringify(report.findings));
});
