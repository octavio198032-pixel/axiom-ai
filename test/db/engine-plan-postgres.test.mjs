// Regresiones detectadas en la verificación funcional sobre staging (PostgreSQL real).
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { createFullPlatformServer } from '../../server.mjs';
import { PostgresSnapshotRepository } from '../../services/db/repositories/snapshot-repository.mjs';

const { Pool } = pg;
const databaseUrl = process.env.DATABASE_URL;

async function startServer() {
  const pool = new Pool({ connectionString: databaseUrl });
  const server = createFullPlatformServer({ pool, sessionSecret: 'engine-plan-regression-secret-32-chars' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = async (method, path, { token, body } = {}) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, json: await res.json() };
  };
  return { pool, api, close: async () => { await new Promise((r) => server.close(r)); await pool.end(); } };
}

test('Engine: plan sin projectId funciona con PostgreSQL y la tarea queda persistida', { skip: !databaseUrl }, async () => {
  const ctx = await startServer();
  try {
    const reg = await ctx.api('POST', '/api/auth/register', { body: { email: `plan-${Date.now()}@test.local`, password: 'Password123456!' } });
    const token = reg.json.token;
    const plan = await ctx.api('POST', '/api/engine/plan', { token, body: { prompt: 'crear una app de inventario' } });
    assert.equal(plan.status, 201);
    const id = plan.json.task.id;
    const get = await ctx.api('GET', `/api/engine/tasks/${id}`, { token });
    assert.equal(get.status, 200);
    const gen = await ctx.api('POST', `/api/engine/tasks/${id}/generate`, { token, body: { name: 'inv' } });
    assert.equal(gen.status, 200);
  } finally { await ctx.close(); }
});

test('Snapshots PostgreSQL: rollback a snapshot inexistente devuelve 404 y no revierte otro', { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl });
  const repo = new PostgresSnapshotRepository(pool);
  const orgId = (await pool.query(`INSERT INTO organizations (name) VALUES ('snap-404') RETURNING id`)).rows[0].id;
  const projectId = (await pool.query(`INSERT INTO projects (org_id, name) VALUES ($1, 'snap-404') RETURNING id`, [orgId])).rows[0].id;
  try {
    const [initial] = await repo.seedInitialBranch(orgId, projectId);
    await assert.rejects(repo.rollbackToSnapshot({ orgId, projectId, targetSnapshotId: '00000000-0000-4000-8000-000000000000' }), (e) => e.statusCode === 404);
    const list = await repo.listSnapshots(orgId, projectId);
    assert.equal(list[0].id, initial.id);
    assert.equal(list[0].status, 'healthy');
  } finally {
    await pool.query('DELETE FROM sandbox_snapshots WHERE org_id = $1', [orgId]).catch(() => {});
    await pool.end();
  }
});

test('Engine PostgreSQL: ciclo completo conserva las rutas de artefactos y execute sin runner es 503', { skip: !databaseUrl }, async () => {
  const ctx = await startServer();
  try {
    const reg = await ctx.api('POST', '/api/auth/register', { body: { email: `cycle-${Date.now()}@test.local`, password: 'Password123456!' } });
    const token = reg.json.token;
    const plan = await ctx.api('POST', '/api/engine/plan', { token, body: { prompt: 'crear una app web de inventario' } });
    const id = plan.json.task.id;
    assert.equal((await ctx.api('POST', `/api/engine/tasks/${id}/generate`, { token, body: { name: 'inv' } })).status, 200);
    const cycle = await ctx.api('POST', `/api/engine/tasks/${id}/cycle`, { token, body: {} });
    assert.equal(cycle.status, 200);
    assert.ok(['awaiting_runner', 'blocked_preflight'].includes(cycle.json.status));
    assert.equal(cycle.json.execution, null);
    const get = await ctx.api('GET', `/api/engine/tasks/${id}`, { token });
    assert.ok(get.json.task.artifacts.length >= 3);
    assert.ok(get.json.task.artifacts.every((artifact) => typeof artifact.path === 'string' && artifact.path.length > 0));
    // verify sobre una tarea que ya no está en generated: 409 explícito, nunca 500
    const verify = await ctx.api('POST', `/api/engine/tasks/${id}/verify`, { token, body: {} });
    assert.ok([200, 409].includes(verify.status));
    // Reproducir verify desde generated con un segundo plan
    const plan2 = await ctx.api('POST', '/api/engine/plan', { token, body: { prompt: 'crear una landing page' } });
    const id2 = plan2.json.task.id;
    await ctx.api('POST', `/api/engine/tasks/${id2}/generate`, { token, body: { name: 'landing' } });
    const verify2 = await ctx.api('POST', `/api/engine/tasks/${id2}/verify`, { token, body: {} });
    assert.equal(verify2.status, 200);
    assert.equal(verify2.json.task.state, 'preflight_passed');
    const exec = await ctx.api('POST', `/api/engine/tasks/${id2}/execute`, { token, body: {} });
    assert.equal(exec.status, 503);
    assert.equal(exec.json.status, 'awaiting_runner');
    assert.equal(exec.json.execution, null);
  } finally { await ctx.close(); }
});

test('Propuestas PostgreSQL: un id que no es UUID devuelve 404, no 500', { skip: !databaseUrl }, async () => {
  const ctx = await startServer();
  try {
    const reg = await ctx.api('POST', '/api/auth/register', { body: { email: `uuid-${Date.now()}@test.local`, password: 'Password123456!' } });
    const token = reg.json.token;
    const res = await ctx.api('POST', '/api/proposals/undefined/approve', { token, body: {} });
    assert.equal(res.status, 404);
  } finally { await ctx.close(); }
});

test('TaskRepository PostgreSQL: save devuelve artefactos con ruta (regresión file_path NULL)', { skip: !databaseUrl }, async () => {
  const { PostgresTaskRepository } = await import('../../services/db/repositories/task-repository.mjs');
  const { TaskEngine, generateWebScaffold } = await import('../../services/engine/task-engine.mjs');
  const pool = new Pool({ connectionString: databaseUrl });
  const orgId = (await pool.query(`INSERT INTO organizations (name) VALUES ('task-repo') RETURNING id`)).rows[0].id;
  const userId = (await pool.query(`INSERT INTO users (email, display_name, password_hash) VALUES ('task-repo@test.local', 't', 'x') RETURNING id`)).rows[0].id;
  await pool.query(`INSERT INTO org_members (org_id, user_id, org_role) VALUES ($1, $2, 'owner')`, [orgId, userId]);
  const repo = new PostgresTaskRepository(pool);
  const engine = new TaskEngine();
  const task = engine.plan({ orgId, userId, prompt: 'crear una pagina de prueba' });
  engine.transition(task.id, 'generating', userId);
  engine.attachArtifacts(task.id, generateWebScaffold({ name: 'a', prompt: 'b' }));
  try {
    const saved = await repo.save(engine.get(task.id, orgId), {});
    assert.ok(saved.artifacts.length >= 3);
    assert.ok(saved.artifacts.every((artifact) => typeof artifact.path === 'string' && artifact.path.length > 0));
    const back = await repo.get(orgId, task.id);
    assert.deepEqual(back.artifacts.map((a) => a.path).sort(), saved.artifacts.map((a) => a.path).sort());
    assert.equal(await repo.get(orgId, 'undefined'), null);
  } finally {
    await pool.query('DELETE FROM generated_artifacts WHERE org_id = $1', [orgId]).catch(() => {});
    await pool.query('DELETE FROM engine_task_events WHERE org_id = $1', [orgId]).catch(() => {});
    await pool.query('DELETE FROM engine_tasks WHERE org_id = $1', [orgId]).catch(() => {});
    await pool.query('DELETE FROM org_members WHERE org_id = $1', [orgId]).catch(() => {});
    await pool.query('DELETE FROM users WHERE email = $1', ['task-repo@test.local']).catch(() => {});
    await pool.query('DELETE FROM organizations WHERE id = $1', [orgId]).catch(() => {});
    await pool.end();
  }
});
