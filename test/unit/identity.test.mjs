import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AuthTeamService,
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
} from '../../src/modules/identity/index.mjs';

const secret = 'identity-test-secret-with-at-least-32-chars';

test('hashPassword verifica la contraseña correcta y rechaza otra', () => {
  const stored = hashPassword('Password2026!');
  assert.equal(verifyPassword('Password2026!', stored), true);
  assert.equal(verifyPassword('WrongPassword2026!', stored), false);
  assert.notEqual(stored, hashPassword('Password2026!'));
});

test('los tokens válidos se verifican y los manipulados se rechazan', () => {
  const token = signSessionToken({ userId: 'user-1', orgId: 'org-1', orgRole: 'developer', exp: Date.now() + 60_000 }, secret);
  const claims = verifySessionToken(token, secret);
  assert.equal(claims.userId, 'user-1');
  assert.match(claims.jti, /^[0-9a-f-]{36}$/i);
  assert.equal(verifySessionToken(`${token}tampered`, secret), null);
  assert.equal(verifySessionToken(token, 'different-secret-with-at-least-32-chars'), null);
});

test('los tokens expirados se rechazan', () => {
  const token = signSessionToken({ userId: 'user-1', exp: Date.now() - 1 }, secret);
  assert.equal(verifySessionToken(token, secret), null);
  assert.equal(verifySessionToken('not-a-token', secret), null);
});

test('registro duplicado devuelve conflicto y login inválido devuelve 401', async () => {
  const service = new AuthTeamService({ sessionSecret: secret });
  await service.registerUser({ email: 'identity@example.com', password: 'Password2026!', displayName: 'Identity', orgId: 'org-1' });
  await assert.rejects(
    service.registerUser({ email: 'identity@example.com', password: 'Password2026!', displayName: 'Identity', orgId: 'org-1' }),
    (error) => error.statusCode === 409,
  );
  await assert.rejects(
    service.login({ email: 'identity@example.com', password: 'WrongPassword2026!' }),
    (error) => error.statusCode === 401,
  );
});

test('un usuario no puede iniciar sesión en otra organización', async () => {
  const service = new AuthTeamService({ sessionSecret: secret });
  await service.registerUser({ email: 'tenant@example.com', password: 'Password2026!', displayName: 'Tenant', orgId: 'org-owner' });
  await assert.rejects(
    service.login({ email: 'tenant@example.com', password: 'Password2026!', orgId: 'org-other' }),
    (error) => error.statusCode === 403,
  );
});

test('RBAC impide que un viewer asigne un rol superior', async () => {
  const service = new AuthTeamService({ sessionSecret: secret });
  await assert.rejects(
    service.addProjectParticipant({
      orgId: 'org-1',
      projectId: 'project-1',
      actorUserId: 'viewer-1',
      actorRole: 'viewer',
      participantEmail: 'dev@example.com',
      participantRole: 'developer',
    }),
    (error) => error.statusCode === 403,
  );
});
