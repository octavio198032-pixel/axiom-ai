import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../../src/app/config.mjs';
import { resolveCorsOrigin } from '../../src/shared/security/origin-policy.mjs';
import { validateWorkspaceFiles } from '../../src/shared/validation/input.mjs';

test('loadConfig valida puerto y orígenes', () => {
  const result = loadConfig({ PORT: '4100', NODE_ENV: 'test', SESSION_SECRET: 'test-session-secret-with-at-least-32-chars', ALLOWED_ORIGINS: 'http://a, http://b' });
  assert.equal(result.port, 4100);
  assert.deepEqual(result.allowedOrigins, ['http://a', 'http://b']);
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /SESSION_SECRET/);
  assert.throws(() => loadConfig({ NODE_ENV: 'test', SESSION_SECRET: 'short' }), /32 caracteres/);
  const ephemeral = loadConfig({ NODE_ENV: 'test' });
  assert.ok(ephemeral.sessionSecret.length >= 32);
  assert.notEqual(ephemeral.sessionSecret, loadConfig({ NODE_ENV: 'test' }).sessionSecret);
});

test('resolveCorsOrigin solo permite orígenes declarados', () => {
  assert.equal(resolveCorsOrigin('http://ok', ['http://ok']), 'http://ok');
  assert.equal(resolveCorsOrigin('http://no', ['http://ok']), null);
});

test('validateWorkspaceFiles normaliza archivos válidos', () => {
  assert.deepEqual(validateWorkspaceFiles([{ path: 'src/a.mjs', content: 'x' }]), [{ path: 'src/a.mjs', content: 'x' }]);
  assert.throws(() => validateWorkspaceFiles('not-an-array'), /arreglo/);
});
