// Prueba RLS con PostgreSQL REAL y un rol de aplicación NO privilegiado.
// Sin DATABASE_URL se omite. Con un rol superusuario/BYPASSRLS también se omite:
// ese caso no valida RLS (lo cubre el job "rls-role" de CI con axiom_app).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import pg from 'pg';
import { createFullPlatformServer } from '../../server.mjs';

const { Pool } = pg;
const DATABASE_URL = process.env.DATABASE_URL;
const pool = DATABASE_URL ? new Pool({ connectionString: DATABASE_URL, max: 4 }) : null;
let skipReason = DATABASE_URL ? false : 'DATABASE_URL no configurada';
if (pool) {
  try {
    const { rows } = await pool.query('SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user');
    if (rows[0]?.rolsuper || rows[0]?.rolbypassrls) skipReason = 'rol superusuario/BYPASSRLS: RLS no aplica (usar axiom_app)';
  } catch (error) { skipReason = `PostgreSQL no disponible: ${error.message}`; }
}
test.after(() => pool?.end());

async function withOrg(orgId, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.current_org_id', $1, true)`, [orgId]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}

test('RLS: lectura, escritura y borrado cruzados entre dos organizaciones se rechazan', { skip: skipReason }, async () => {
  const a = crypto.randomUUID(); const b = crypto.randomUUID();
  await withOrg(a, (c) => c.query(`INSERT INTO organizations (id, name) VALUES ($1, 'A')`, [a]));
  await withOrg(b, (c) => c.query(`INSERT INTO organizations (id, name) VALUES ($1, 'B')`, [b]));
  await withOrg(a, (c) => c.query(`INSERT INTO projects (id, org_id, name) VALUES (gen_random_uuid(), $1, 'proj-a')`, [a]));
  await withOrg(b, (c) => c.query(`INSERT INTO projects (id, org_id, name) VALUES (gen_random_uuid(), $1, 'proj-b')`, [b]));

  const seenA = await withOrg(a, (c) => c.query('SELECT name FROM projects'));
  assert.deepEqual(seenA.rows.map((r) => r.name), ['proj-a']);
  assert.equal((await pool.query('SELECT count(*)::int n FROM projects WHERE org_id = $1', [a])).rows[0].n, 0, 'sin contexto no hay filas');
  await assert.rejects(() => withOrg(a, (c) => c.query(`INSERT INTO projects (id, org_id, name) VALUES (gen_random_uuid(), $1, 'evil')`, [b])), (e) => e.code === '42501');
  assert.equal((await withOrg(a, (c) => c.query(`UPDATE projects SET name = 'x' WHERE org_id = $1 RETURNING 1`, [b]))).rowCount, 0);
  assert.equal((await withOrg(a, (c) => c.query(`DELETE FROM projects WHERE org_id = $1 RETURNING 1`, [b]))).rowCount, 0);
});

test('RLS: el contexto tenant local no se filtra al devolver la conexión al pool', { skip: skipReason }, async () => {
  const org = crypto.randomUUID();
  await withOrg(org, (c) => c.query(`INSERT INTO organizations (id, name) VALUES ($1, 'C')`, [org]));
  const client = await pool.connect();
  await client.query('BEGIN'); await client.query(`SELECT set_config('app.current_org_id', $1, true)`, [org]); await client.query('COMMIT');
  const setting = (await client.query(`SELECT coalesce(current_setting('app.current_org_id', true), '') AS s`)).rows[0].s;
  client.release();
  assert.equal(setting, '');
});

test('Auditoría: immutable_audit_logs es append-only', { skip: skipReason }, async () => {
  const org = crypto.randomUUID();
  await withOrg(org, (c) => c.query(`INSERT INTO organizations (id, name) VALUES ($1, 'D')`, [org]));
  await withOrg(org, (c) => c.query(`INSERT INTO immutable_audit_logs (org_id, action, payload_sha256) VALUES ($1, 'x', 'h')`, [org]));
  await assert.rejects(() => withOrg(org, (c) => c.query(`UPDATE immutable_audit_logs SET action = 'tampered' WHERE org_id = $1`, [org])), /solo inserción/);
  await assert.rejects(() => withOrg(org, (c) => c.query(`DELETE FROM immutable_audit_logs WHERE org_id = $1`, [org])), /solo inserción/);
});

test('HTTP + PostgreSQL: registro, login (membresía vía RLS), aislamiento y auditoría persistida', { skip: skipReason }, async (t) => {
  const server = createFullPlatformServer({ pool, sessionSecret: 'rls-integration-secret-32-characters!' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = async (method, path, { token, body } = {}) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, json: await res.json() };
  };
  const a = await api('POST', '/api/auth/register', { body: { email: `rls-a-${Date.now()}@test.local`, password: 'Password123456!' } });
  const b = await api('POST', '/api/auth/register', { body: { email: `rls-b-${Date.now()}@test.local`, password: 'Password123456!' } });
  assert.equal(a.status, 201); assert.equal(b.status, 201);
  assert.equal(a.json.user.orgRole, 'owner');
  const loginA = await api('POST', '/api/auth/login', { body: { email: a.json.user.email, password: 'Password123456!' } });
  assert.equal(loginA.status, 200, 'el login debe funcionar con RLS y rol no privilegiado');
  assert.equal(loginA.json.user.orgId, a.json.user.orgId);
  const foreign = await api('POST', '/api/auth/login', { body: { email: a.json.user.email, password: 'Password123456!', orgId: b.json.user.orgId } });
  assert.equal(foreign.status, 403);
  const projectsA = await api('GET', '/api/projects', { token: loginA.json.token });
  assert.ok(projectsA.json.projects.every((p) => p.orgId === a.json.user.orgId));
  const audit = await api('GET', '/api/audit-log', { token: loginA.json.token });
  assert.equal(audit.status, 200);
  assert.ok(audit.json.events.every((e) => e.orgId === a.json.user.orgId));
});
