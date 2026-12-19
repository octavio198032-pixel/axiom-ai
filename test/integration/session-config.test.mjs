import test from 'node:test';
import assert from 'node:assert/strict';
import { createFullPlatformServer } from '../../server.mjs';
import { AuthTeamService } from '../../services/auth/auth-team-service.mjs';

test('integración: el servidor acepta el secreto de sesión inyectado', async (t) => {
  const secret = 'custom-session-secret-for-tests-32-chars';
  const authTeamService = new AuthTeamService({ sessionSecret: secret });
  const server = createFullPlatformServer({ authTeamService, sessionSecret: secret });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const session = await authTeamService.registerUser({
    email: `session-${Date.now()}@test.local`,
    password: 'Password2026!',
    orgId: 'session-org',
    createOrganization: true,
  });

  const response = await fetch(`http://127.0.0.1:${port}/api/credits`, {
    headers: { Authorization: `Bearer ${session.token}` },
  });
  assert.equal(response.status, 200);
});
