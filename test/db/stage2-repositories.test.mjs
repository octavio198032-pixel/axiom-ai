import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import pg from 'pg';
import { migrateDatabase } from '../../src/app/database.mjs';
import { PostgresProposalRepository } from '../../services/db/repositories/proposal-repository.mjs';
import { PostgresRepairRepository } from '../../services/db/repositories/repair-repository.mjs';
import { PostgresSnapshotRepository } from '../../services/db/repositories/snapshot-repository.mjs';
import { PostgresLedgerRepository } from '../../services/db/repositories/ledger-repository.mjs';
import { PostgresTaskRepository } from '../../services/db/repositories/task-repository.mjs';

const { Pool } = pg;
const databaseUrl = process.env.DATABASE_URL;

test('repositorios de Etapa 2 sobreviven al cierre y reapertura del pool', { skip: !databaseUrl }, async (t) => {
  const pool = new Pool({ connectionString: databaseUrl });
  const orgId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const projectId = crypto.randomUUID();
  const taskId = crypto.randomUUID();
  const proposalId = crypto.randomUUID();
  const repairId = crypto.randomUUID();
  try {
    await migrateDatabase({ pool });
    await pool.query('INSERT INTO organizations (id, name) VALUES ($1, $2)', [orgId, 'Stage 2 repositories']);
    await pool.query('INSERT INTO users (id, email, display_name, password_hash) VALUES ($1, $2, $3, $4)', [userId, `stage2-${crypto.randomUUID().slice(0, 8)}@test.local`, 'Stage 2 User', 'fake-hash']);
    await pool.query("INSERT INTO org_members (org_id, user_id, org_role) VALUES ($1, $2, 'developer')", [orgId, userId]);
    await pool.query('INSERT INTO projects (id, org_id, name, created_by) VALUES ($1, $2, $3, $4)', [projectId, orgId, 'Stage 2 Project', userId]);

    const taskRepository = new PostgresTaskRepository(pool);
    await taskRepository.save({ id: taskId, orgId, userId, projectId, target: 'web', prompt: 'Persistir reparación durable', state: 'generated', skills: [], approvalsRequired: [], revision: 1, artifacts: [{ path: 'src/main.jsx', content: 'export default function App(){}' }], events: [] });
    const snapshotRepository = new PostgresSnapshotRepository(pool);
    const initial = await snapshotRepository.seedInitialBranch(orgId, projectId, userId);
    const ledgerRepository = new PostgresLedgerRepository(pool);
    await ledgerRepository.recordUsage({ orgId, projectId, featureName: 'stage2-test', tokensUsed: 10, costUsd: 0.01 });
    const proposalRepository = new PostgresProposalRepository(pool);
    await proposalRepository.create({ id: proposalId, orgId, projectId, riskLevel: 'low', plainExplanation: 'Durable proposal', sastReport: { passed: true }, rlsVerified: false, smokePassed: false, status: 'pending' });
    const repairRepository = new PostgresRepairRepository(pool);
    await repairRepository.create({ proposalId: repairId, orgId, taskId, createdBy: userId, baseHashes: { 'src/main.jsx': 'hash' }, proposal: { patches: [{ path: 'src/main.jsx', content: 'export default function App(){return null}' }] } });

    await pool.end();
    const reopenedPool = new Pool({ connectionString: databaseUrl });
    t.after(() => reopenedPool.end());
    const recoveredSnapshot = await new PostgresSnapshotRepository(reopenedPool).listSnapshots(orgId, projectId);
    const recoveredCredits = await new PostgresLedgerRepository(reopenedPool).getSummary(orgId);
    const recoveredProposal = await new PostgresProposalRepository(reopenedPool).get(orgId, proposalId);
    const recoveredRepair = await new PostgresRepairRepository(reopenedPool).get(orgId, repairId);
    assert.equal(recoveredSnapshot[0].id, initial[0].id);
    assert.equal(recoveredCredits.entries.length, 1);
    assert.equal(recoveredProposal.revision, 1);
    assert.deepEqual(recoveredRepair.proposal.patches[0].path, 'src/main.jsx');
    const approved = await new PostgresRepairRepository(reopenedPool).approve(orgId, repairId, userId, recoveredRepair.revision);
    assert.equal(approved.status, 'approved');
    const applied = await new PostgresRepairRepository(reopenedPool).markApplied(orgId, repairId, approved.revision);
    assert.equal(applied.status, 'applied');
  } finally {
    const cleanup = new Pool({ connectionString: databaseUrl });
    await cleanup.query('DELETE FROM organizations WHERE id = $1', [orgId]).catch(() => {});
    await cleanup.end();
    if (!pool.ended) await pool.end();
  }
});
