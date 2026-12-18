import { isUuid } from './uuid.mjs';
const mapRepair = (row) => row && ({
  proposalId: row.id,
  orgId: row.org_id,
  taskId: row.task_id,
  createdBy: row.created_by,
  approvedBy: row.approved_by,
  proposal: row.proposal,
  baseHashes: row.base_hashes,
  status: row.status,
  revision: row.revision,
  createdAt: row.created_at,
  approvedAt: row.approved_at,
  appliedAt: row.applied_at,
  updatedAt: row.updated_at,
});

export class PostgresRepairRepository {
  constructor(pool) { if (!pool) throw new Error('PostgresRepairRepository requiere un pool.'); this.pool = pool; }
  async withOrganization(orgId, callback) {
    const client = await this.pool.connect();
    try { await client.query('BEGIN'); await client.query("SELECT set_config('app.current_org_id', $1, true)", [orgId]); const result = await callback(client); await client.query('COMMIT'); return result; }
    catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; } finally { client.release(); }
  }
  async create({ proposalId, orgId, taskId, createdBy, proposal, baseHashes }) {
    return this.withOrganization(orgId, async (client) => {
      const result = await client.query(`INSERT INTO engine_repair_proposals (id, org_id, task_id, created_by, proposal, base_hashes) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb) RETURNING *`, [proposalId, orgId, taskId, createdBy, JSON.stringify(proposal ?? {}), JSON.stringify(baseHashes ?? {})]);
      return mapRepair(result.rows[0]);
    });
  }
  async get(orgId, proposalId) {
    if (!isUuid(orgId) || !isUuid(proposalId)) return null;
    return this.withOrganization(orgId, async (client) => {
      const result = await client.query('SELECT * FROM engine_repair_proposals WHERE org_id = $1 AND id = $2', [orgId, proposalId]);
      return mapRepair(result.rows[0]);
    });
  }
  async approve(orgId, proposalId, approvedBy, expectedRevision) {
    return this.withOrganization(orgId, async (client) => {
      const result = await client.query(`UPDATE engine_repair_proposals SET status = 'approved', approved_by = $3, approved_at = now(), revision = revision + 1, updated_at = now() WHERE org_id = $1 AND id = $2 AND status = 'pending' AND revision = $4 RETURNING *`, [orgId, proposalId, approvedBy, expectedRevision]);
      if (!result.rows[0]) throw Object.assign(new Error('La propuesta de reparación ya fue aprobada o cambió de revisión.'), { code: 'REPAIR_REVISION_CONFLICT', statusCode: 409 });
      return mapRepair(result.rows[0]);
    });
  }
  async markApplied(orgId, proposalId, expectedRevision) {
    return this.withOrganization(orgId, async (client) => {
      const result = await client.query(`UPDATE engine_repair_proposals SET status = 'applied', applied_at = now(), revision = revision + 1, updated_at = now() WHERE org_id = $1 AND id = $2 AND status = 'approved' AND revision = $3 RETURNING *`, [orgId, proposalId, expectedRevision]);
      if (!result.rows[0]) throw Object.assign(new Error('La propuesta de reparación no está en estado aprobado.'), { code: 'REPAIR_REVISION_CONFLICT', statusCode: 409 });
      return mapRepair(result.rows[0]);
    });
  }
}
