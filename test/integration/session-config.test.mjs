import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createFullPlatformServer } from '../../server.mjs';
import { AuthTeamService, signSessionToken } from '../../services/auth/auth-team-service.mjs';

test('integración: el servidor acepta el secreto de sesión inyectado', async (t) => {
  const secret = 'custom-session-secret-for-tests-32-chars';
  const authTeamService = new AuthTeamService({ sessionSecret: secret });
  const server = createFullPlatformServer({ authTeamService, sessionSecret: secret });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const token = signSessionToken({
    userId: crypto.randomUUID(),
    orgId: crypto.randomUUID(),
    orgRole: 'viewer',
    exp: Date.now() + 60_000,
  }, secret);

  const response = await fetch(`http://127.0.0.1:${port}/api/credits`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(response.status, 200);
});
