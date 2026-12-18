import test from 'node:test';
import assert from 'node:assert/strict';
import { SandboxAdapter } from '../../services/engine/sandbox-adapter.mjs';

const image = process.env.AXIOM_DOCKER_IMAGE;
const dockerAvailable = process.env.CI === 'true' && image;

test('runner Docker real ejecuta build/tests con red bloqueada y evidencia firmada', { skip: dockerAvailable ? false : 'Requiere CI y AXIOM_DOCKER_IMAGE fijada por digest' }, async () => {
  const adapter = new SandboxAdapter({ image, dockerBin: process.env.DOCKER_BIN ?? 'docker', timeoutMs: 120_000, evidenceSecret: 'ci-runner-evidence-secret-32-chars!' });
  const artifacts = [
    { path: 'package.json', content: JSON.stringify({ name: 'axiom-runner-fixture', version: '1.0.0', private: true, dependencies: { react: 'file:vendor/react', 'react-dom': 'file:vendor/react-dom' }, scripts: { build: 'node build.mjs', test: 'node test.mjs' } }) },
    { path: 'vendor/react/package.json', content: JSON.stringify({ name: 'react', version: '0.0.0' }) },
    { path: 'vendor/react-dom/package.json', content: JSON.stringify({ name: 'react-dom', version: '0.0.0' }) },
    { path: 'build.mjs', content: "import { writeFile } from 'node:fs/promises'; await writeFile('dist.txt', 'build-ok');" },
    { path: 'test.mjs', content: "import { readFile } from 'node:fs/promises'; const value = await readFile('dist.txt', 'utf8'); if (value !== 'build-ok') throw new Error('build output inválido');" },
    { path: 'index.html', content: '<!doctype html><html><body>fixture</body></html>' },
    { path: 'src/main.jsx', content: 'console.log("fixture")' },
  ];
  const result = await adapter.execute({ taskId: 'ci-docker-fixture', artifacts, target: 'web' });
  assert.equal(result.status, 'passed', result.logs);
  assert.equal(result.passed, true);
  assert.equal(result.buildExecuted, true);
  assert.equal(result.testsExecuted, true);
  assert.equal(result.network, 'none');
  assert.match(result.containerImage, /^node@sha256:/);
  assert.equal(result.executionEvidence.source, 'axiom-sandbox-runner');
  assert.equal(result.executionEvidence.verified, true);
  assert.equal(adapter.verifyEvidence(result.executionEvidence), true);
  assert.equal(result.executionEvidence.build.passed, true);
  assert.equal(result.executionEvidence.tests.passed, true);
  assert.equal(result.executionEvidence.security.passed, true);
});
