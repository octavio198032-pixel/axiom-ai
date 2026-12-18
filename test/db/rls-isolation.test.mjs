import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import pg from 'pg';
import { migrateDatabase } from '../../src/app/database.mjs';

const { Pool } = pg;
const databaseUrl = process.env.DATABASE_URL;

test('PostgreSQL RLS oculta organizaciones y proyectos de otro tenant', { skip: !databaseUrl }, async (t) => {
  const admin = new Pool({ connectionString: databaseUrl });
  const suffix = crypto.randomUUID().replaceAll('-', '').slice(0, 12);
  const role = `axiom_rls_${suffix}`;
  const password = `Rls_${crypto.randomUUID()}!`;
  const orgA = crypto.randomUUID();
  const orgB = crypto.randomUUID();
  const projectA = crypto.randomUUID();
  const projectB = crypto.randomUUID();
  try {
    await migrateDatabase({ pool: admin });
    await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}'`);
    await admin.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    await admin.query(`GRANT SELECT ON organizations, users, org_members, projects TO ${role}`);
    await admin.query('INSERT INTO organizations (id, name) VALUES ($1, $2), ($3, $4)', [orgA, 'RLS A', orgB, 'RLS B']);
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
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  } finally {
    await admin.query(`DROP ROLE IF EXISTS ${role}`).catch(() => {});
    await admin.end();
  }
});
