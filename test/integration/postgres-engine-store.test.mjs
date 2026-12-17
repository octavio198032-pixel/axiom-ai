import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createDatabasePool } from '../../src/app/database.mjs';
import { PostgresPlatformStore } from '../../services/persistence/postgres-platform-store.mjs';

const skipReason = process.env.DATABASE_URL ? false : 'DATABASE_URL no está configurada';

test('PostgresPlatformStore persiste engine task, eventos y artefactos dentro del tenant', { skip: skipReason }, async () => {
  const pool = createDatabasePool();
  const store = new PostgresPlatformStore(pool);
  const orgId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const taskId = crypto.randomUUID();
  const projectId = crypto.randomUUID();
  const email = `engine-${taskId}@integration.invalid`;
  let insertedOrg = false;
  let insertedUser = false;

  try {
    await pool.query('INSERT INTO organizations (id, name) VALUES ($1, $2)', [orgId, 'Engine integration test']);
    insertedOrg = true;
    await pool.query('INSERT INTO users (id, email, display_name, password_hash) VALUES ($1, $2, $3, $4)', [userId, email, 'Engine Test', 'integration-only']);
    insertedUser = true;
    const project = await store.getOrCreateProject(orgId, { id: projectId, name: 'Engine test project' }, userId);

    const task = {
      id: taskId,
      orgId,
      userId,
      projectId: project.id,
      target: 'web',
      domain: 'web',
      prompt: 'Build a small test dashboard',
      state: 'generated',
      skills: [{ id: 'web-react', advisoryOnly: true }],
      approvalsRequired: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      events: [{ id: crypto.randomUUID(), type: 'planned', at: new Date().toISOString(), metadata: { source: 'integration-test' } }],
      artifacts: [{ path: 'src/App.tsx', content: 'export const App = () => null;\n', sha256: crypto.createHash('sha256').update('export const App = () => null;\n').digest('hex') }],
    };

    const saved = await store.saveEngineTask(task);
    assert.equal(saved.id, taskId);
    assert.equal(saved.state, 'generated');
    assert.equal(saved.events.length, 1);
    assert.equal(saved.artifacts[0].path, 'src/App.tsx');
    await assert.rejects(
      store.withOrganization(orgId, (client) => client.query(
        'INSERT INTO generated_artifacts (org_id, task_id, file_path, content, sha256) VALUES ($1, $2, $3, $4, $5)',
        [orgId, taskId, '../escape', 'x', 'a'.repeat(64)],
      )),
      (error) => error.code === '23514',
    );
    assert.equal(await store.getEngineTask(crypto.randomUUID(), taskId), null);
  } finally {
    if (insertedOrg) await pool.query('DELETE FROM organizations WHERE id = $1', [orgId]);
    if (insertedUser) await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    await pool.end();
  }
});
