import crypto from 'node:crypto';

const mapSnapshot = (row) => row && ({
  id: row.id,
  projectId: row.project_id,
  parentSnapshotId: row.parent_snapshot_id,
  branchName: row.branch_name,
  versionLabel: row.version_label,
  commitMessage: row.commit_message,
  storageRef: row.storage_ref,
  status: row.status,
  createdBy: row.created_by,
  createdAt: row.created_at,
  revision: row.revision,
});

export class PostgresSnapshotRepository {
  constructor(pool) { if (!pool) throw new Error('PostgresSnapshotRepository requiere un pool.'); this.pool = pool; }
  async withOrg(orgId, fn) {
    const client = await this.pool.connect();
    try { await client.query('BEGIN'); await client.query("SELECT set_config('app.current_org_id', $1, true)", [orgId]); const result = await fn(client); await client.query('COMMIT'); return result; }
    catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; } finally { client.release(); }
  }
  async seedInitialBranch(orgId, projectId, actorId = null) {
    return this.withOrg(orgId, async (client) => {
      const existing = await client.query('SELECT * FROM sandbox_snapshots WHERE org_id = $1 AND project_id = $2 ORDER BY created_at, id', [orgId, projectId]);
      if (existing.rows.length) return existing.rows.map(mapSnapshot);
      const row = await client.query(`INSERT INTO sandbox_snapshots (id, org_id, project_id, branch_name, version_label, commit_message, storage_ref, status, created_by) VALUES ($1,$2,$3,'main','v1.0','Initial baseline & RLS policies',$4,'healthy',$5) RETURNING *`, [crypto.randomUUID(), orgId, projectId, `snapshots/${projectId}/v1.0.tar.zst`, actorId]);
      return [mapSnapshot(row.rows[0])];
    });
  }
  async forkBranch({ orgId, projectId, sourceSnapshotId, newBranchName, actorId }) {
    return this.withOrg(orgId, async (client) => {
      const rows = await client.query('SELECT * FROM sandbox_snapshots WHERE org_id = $1 AND project_id = $2 ORDER BY created_at, id', [orgId, projectId]);
      const parent = rows.rows.find((item) => item.id === sourceSnapshotId) ?? rows.rows.at(-1);
      if (!parent) throw new Error('Snapshot no encontrado');
      const row = await client.query(`INSERT INTO sandbox_snapshots (org_id, project_id, parent_snapshot_id, branch_name, version_label, commit_message, storage_ref, status, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,'healthy',$8) RETURNING *`, [orgId, projectId, parent.id, newBranchName, `${parent.version_label}-fork`, `Forked experimental branch from ${parent.version_label}`, `snapshots/${projectId}/${newBranchName}-${Date.now()}.tar.zst`, actorId]);
      return mapSnapshot(row.rows[0]);
    });
  }
  async rollbackToSnapshot({ orgId, projectId, targetSnapshotId }) {
    return this.withOrg(orgId, async (client) => {
      const rows = await client.query('SELECT * FROM sandbox_snapshots WHERE org_id = $1 AND project_id = $2 ORDER BY created_at, id', [orgId, projectId]);
      const target = rows.rows.find((item) => item.id === targetSnapshotId);
      if (!target) throw Object.assign(new Error('Snapshot no encontrado'), { statusCode: 404 });
      await client.query("UPDATE sandbox_snapshots SET status = 'reverted', revision = revision + 1 WHERE org_id = $1 AND project_id = $2 AND id <> $3 AND created_at >= $4", [orgId, projectId, target.id, target.created_at]);
      await client.query("UPDATE sandbox_snapshots SET status = 'healthy', revision = revision + 1 WHERE org_id = $1 AND id = $2", [orgId, target.id]);
      return { restoredSnapshot: mapSnapshot({ ...target, status: 'healthy', revision: Number(target.revision ?? 1) + 1 }), zeroCostWaiverApplied: true };
    });
  }
  async listSnapshots(orgId, projectId) { return this.seedInitialBranch(orgId, projectId); }
}
