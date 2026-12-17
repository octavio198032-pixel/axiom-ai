// test/platform-e2e.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFullPlatformServer } from '../server.mjs';
import { ensureOrg } from './helpers/db.mjs';
const UNIQ = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

test('Flujo completo E2E: registro, login, AST, SAST, equipo RBAC, rollback y PR', async (t) => {
  const server = createFullPlatformServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  t.after(() => server.close());

  // 1. Registro de usuario
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-lang': 'es' },
    body: JSON.stringify({
      email: `arquitecto-${UNIQ}-empresa.com@test.local`,
      displayName: 'Arquitecto Principal',
      password: 'Password2026!',
      lang: 'es',
    }),
  });
  assert.equal(regRes.status, 201);
  const { token, user } = await regRes.json();
  assert.ok(token);
  // El creador de la organización es owner (bootstrap de administración).
  assert.equal(user.orgRole, 'owner');

  // 2. Análisis AST y SAST con código limpio
  const analyzeRes = await fetch(`${baseUrl}/api/workspace/analyze`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'x-lang': 'es',
    },
    body: JSON.stringify({
      files: [
        {
          path: 'src/orders.mjs',
          content: 'export function listOrders(orgId) { return orgId; }',
        },
      ],
      lang: 'es',
    }),
  });
  assert.equal(analyzeRes.status, 200);
  const workspace = await analyzeRes.json();
  assert.equal(workspace.astGraph.nodeCount, 1);
  assert.equal(workspace.proposal.sastReport.passed, true);

  // 3. Aprobar propuesta y generar preview de Pull Request
  const approveRes = await fetch(`${baseUrl}/api/proposals/${workspace.proposal.id}/approve`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'x-lang': 'es',
    },
    body: JSON.stringify({ lang: 'es' }),
  });
  assert.equal(approveRes.status, 200);
  const approved = await approveRes.json();
  assert.equal(approved.status, 'approved');
  assert.equal(approved.prPreview.target, 'main');

  // 4. Agregar participante al proyecto
  const memberRes = await fetch(`${baseUrl}/api/projects/${workspace.projectId}/members`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'x-lang': 'es',
    },
    body: JSON.stringify({
      email: `revisor-${UNIQ}-empresa.com@test.local`,
      displayName: 'Revisor QA',
      role: 'reviewer',
      lang: 'es',
    }),
  });
  assert.equal(memberRes.status, 201);
  const memberData = await memberRes.json();
  assert.equal(memberData.participant.role, 'reviewer');

  // 5. Rollback con garantía de costo $0
  const rollbackRes = await fetch(`${baseUrl}/api/projects/${workspace.projectId}/rollback`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'x-lang': 'es',
    },
    body: JSON.stringify({ targetSnapshotId: workspace.snapshots[0].id }),
  });
  assert.equal(rollbackRes.status, 200);
  const rolled = await rollbackRes.json();
  assert.equal(rolled.zeroCostWaiverApplied, true);
  assert.equal(rolled.credits.waivedRegressionsCount, 1);
});


test('Seguridad: rechaza acceso sin token a rutas protegidas', async (t) => {
  const server = createFullPlatformServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  t.after(() => server.close());

  const res = await fetch(`http://127.0.0.1:${port}/api/credits`, {
    headers: { 'x-org-id': 'tenant-falso' },
  });
  assert.equal(res.status, 401);
});

test('Seguridad: no permite que un token de viewer analice código', async (t) => {
  const { AuthTeamService, signSessionToken } = await import('../services/auth/auth-team-service.mjs');
  const crypto = await import('node:crypto');
  const secret = 'test-session-secret-which-is-long-enough';
  const authTeamService = new AuthTeamService({ sessionSecret: secret });
  const server = createFullPlatformServer({ authTeamService });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  t.after(() => server.close());

  // El servidor de prueba valida los tokens firmados con el secreto de entorno.
  // Este test usa el secreto de entorno explícito para mantener la prueba determinista.
  const token = signSessionToken({
    userId: crypto.randomUUID(),
    orgId: crypto.randomUUID(),
    orgRole: 'viewer',
    exp: Date.now() + 60_000,
  }, process.env.SESSION_SECRET ?? 'dev-session-secret-2026');

  const res = await fetch(`http://127.0.0.1:${port}/api/workspace/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ files: [] }),
  });
  assert.equal(res.status, 403);
});


test('SAST: detecta rutas de archivo inseguras y claves privadas', async () => {
  const { SastScannerService } = await import('../services/security/sast-scanner.mjs');
  const scanner = new SastScannerService();
  const report = scanner.scanFiles([
    { path: '../secrets.env', content: 'export const x = 1;' },
    { path: 'src/key.pem', content: '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----' },
  ]);
  assert.equal(report.passed, false);
  assert.ok(report.findings.some((item) => item.rule === 'UNSAFE_FILE_PATH'));
  assert.ok(report.findings.some((item) => item.rule === 'PRIVATE_KEY'));
});
