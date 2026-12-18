import test from 'node:test';
import assert from 'node:assert/strict';
import { SastScannerService } from './sast-scanner.mjs';

const scanner = new SastScannerService();
const rulesFor = (content, path = 'src/app.mjs') => scanner.scanFiles([{ path, content }]).findings.map((f) => f.rule);

test('SAST detecta claves AWS, Stripe y tokens de GitHub', () => {
  assert.ok(rulesFor("const a = 'AKIAABCDEFGHIJKLMNOP';").includes('AWS_ACCESS_KEY'));
  assert.ok(rulesFor("const s = 'sk_live_abcdefghijklmnop1234';").includes('STRIPE_LIVE_KEY'));
  assert.ok(rulesFor(`const g = 'ghp_${'a'.repeat(36)}';`).includes('GITHUB_TOKEN'));
});

test('SAST detecta secretos genéricos asignados y claves privadas', () => {
  assert.ok(rulesFor("const password = 'SuperSecreto123';").includes('GENERIC_SECRET'));
  assert.ok(rulesFor("apiKey: 'abcdefghijklmnopqrst'").includes('GENERIC_SECRET'));
  assert.ok(rulesFor('-----BEGIN RSA PRIVATE KEY-----', 'src/key.pem').includes('PRIVATE_KEY'));
});

test('SAST no genera falsos positivos con texto normal', () => {
  assert.equal(scanner.scanFiles([{ path: 'src/ok.mjs', content: 'export function list(orgId) { return orgId; }' }]).passed, true);
});

test('SAST rechaza rutas absolutas y traversal (incluido Windows)', () => {
  assert.ok(rulesFor('x', '../secrets.env').includes('UNSAFE_FILE_PATH'));
  assert.ok(rulesFor('x', 'C:\\\\secrets.env').includes('UNSAFE_FILE_PATH'));
  assert.ok(rulesFor('x', '/etc/passwd').includes('UNSAFE_FILE_PATH'));
});
