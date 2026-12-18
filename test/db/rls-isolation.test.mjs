import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import pg from 'pg';
import { migrateDatabase } from '../../src/app/database.mjs';
import { PostgresTaskRepository } from '../../services/db/repositories/task-repository.mjs';

const { Pool } = pg;
const databaseUrl = process.env.DATABASE_URL;

test('PostgreSQL RLS oculta organizaciones y proyectos de otro tenant y protege el login', { skip: !databaseUrl }, async (t) => {
  const admin = new Pool({ connectionString: databaseUrl });
  const suffix = crypto.randomUUID().replaceAll('-', '').slice(0, 12);
  const role = `axiom_rls_${suffix}`;
  const password = `Rls_${crypto.randomUUID()}!`;
  const orgA = crypto.randomUUID();
  const orgB = crypto.randomUUID();
  const userA = crypto.randomUUID();
  const projectA = crypto.randomUUID();
  const projectB = crypto.randomUUID();
  try {
    await migrateDatabase({ pool: admin });
    await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}'`);
    await admin.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    await admin.query(`GRANT SELECT ON organizations, projects, org_members TO ${role}`);
    await admin.query(`GRANT EXECUTE ON FUNCTION auth_lookup_user_by_email(TEXT) TO ${role}`);
    await admin.query('INSERT INTO organizations (id, name) VALUES ($1, $2), ($3, $4)', [orgA, 'RLS A', orgB, 'RLS B']);
    await admin.query('INSERT INTO users (id, email, display_name, password_hash) VALUES ($1, $2, $3, $4)', [userA, `rls-${suffix}@test.local`, 'RLS User', 'fake-hash']);
    await admin.query("INSERT INTO org_members (org_id, user_id, org_role) VALUES ($1, $2, 'developer')", [orgA, userA]);
    await admin.query('INSERT INTO projects (id, org_id, name) VALUES ($1, $2, $3), ($4, $5, $6)', [projectA, orgA, 'Project A', projectB, orgB, 'Project B']);
    const tenant = new Pool({ connectionString: databaseUrl.replace(/:\/\/([^:]+):([^@]+)@/, `://${role}:${encodeURIComponent(password)}@`) });
    t.after(async () => tenant.end());
    const client = await tenant.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_org_id', $1, true)`, [orgA]);
      const organizations = await client.query('SELECT id FROM organizations ORDER BY id');
      const projects = await client.query('SELECT id FROM projects ORDER BY id');
      assert.deepEqual(organizations.rows.map(row => row.id), [orgA]);
      assert.deepEqual(projects.rows.map(row => row.id), [projectA]);
      const lookup = await client.query('SELECT id, org_id, email FROM auth_lookup_user_by_email($1)', [`rls-${suffix}@test.local`]);
      assert.deepEqual(lookup.rows, [{ id: userA, org_id: orgA, email: `rls-${suffix}@test.local` }]);
      await assert.rejects(client.query('SELECT id FROM users'), /permission denied/);
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  } finally {
    await admin.query(`DROP OWNED BY ${role}`).catch(() => {});
    await admin.query(`DROP ROLE IF EXISTS ${role}`).catch(() => {});
    await admin.end();
  }
});

test('PostgresTaskRepository recupera tarea, eventos y artefactos tras reabrir el pool', { skip: !databaseUrl }, async (t) => {
  const pool = new Pool({ connectionString: databaseUrl });
  const orgId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const taskId = crypto.randomUUID();
  const email = `repo-${crypto.randomUUID().slice(0, 8)}@test.local`;
  try {
    await migrateDatabase({ pool });
    await pool.query('INSERT INTO organizations (id, name) VALUES ($1, $2)', [orgId, 'Repository test']);
    await pool.query('INSERT INTO users (id, email, display_name, password_hash) VALUES ($1, $2, $3, $4)', [userId, email, 'Repository User', 'fake-hash']);
    await pool.query("INSERT INTO org_members (org_id, user_id, org_role) VALUES ($1, $2, 'developer')", [orgId, userId]);
    const repository = new PostgresTaskRepository(pool);
    const saved = await repository.save({
      id: taskId, orgId, userId, projectId: null, target: 'web', prompt: 'Persistir tarea durable', state: 'planned',
      skills: [], approvalsRequired: [], revision: 1, artifacts: [{ path: 'README.md', content: '# durable' }],
      events: [{ id: crypto.randomUUID(), type: 'planned', at: new Date().toISOString(), metadata: { test: true } }],
    });
    assert.equal(saved.revision, 1);
    const reopenedPool = new Pool({ connectionString: databaseUrl });
    t.after(async () => reopenedPool.end());
    const recovered = await new PostgresTaskRepository(reopenedPool).get(orgId, taskId);
    assert.equal(recovered.id, taskId);
    assert.equal(recovered.orgId, orgId);
    assert.equal(recovered.artifacts[0].content, '# durable');
    assert.equal(recovered.events[0].type, 'planned');
    await assert.rejects(repository.save({ ...saved, state: 'generated' }, { expectedRevision: 0 }), /Conflicto de revisión/);
  } finally {
    await pool.query('DELETE FROM organizations WHERE id = $1', [orgId]).catch(() => {});
    await pool.end();
  }
});
