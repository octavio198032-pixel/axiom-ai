import { isUuid, notFoundError } from './uuid.mjs';
const mapProposal = (row) => {
  if (!row) return null;
  const payload = row.diff_payload ?? {};
  return {
    ...payload,
    id: row.id,
    orgId: row.org_id,
    projectId: row.project_id,
    riskLevel: row.risk_level,
    plainExplanation: row.plain_explanation,
    sastReport: payload.sastReport ?? null,
    rlsVerified: row.rls_passed,
    rlsStatus: payload.rlsStatus ?? (row.rls_passed ? 'passed' : 'not_verified'),
    smokePassed: row.smoke_passed,
    smokeTestStatus: payload.smokeTestStatus ?? (row.smoke_passed ? 'passed' : 'not_run'),
    estimatedCostUsd: Number(row.estimated_cost_usd),
    status: row.status,
    approvedBy: row.approved_by,
    revision: row.revision,
    baseHashes: row.base_hashes,
    createdAt: row.created_at,
  };
};

export class PostgresProposalRepository {
  constructor(pool) { if (!pool) throw new Error('PostgresProposalRepository requiere un pool.'); this.pool = pool; }
  async withOrganization(orgId, callback) {
    const client = await this.pool.connect();
    try { await client.query('BEGIN'); await client.query("SELECT set_config('app.current_org_id', $1, true)", [orgId]); const result = await callback(client); await client.query('COMMIT'); return result; }
    catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; } finally { client.release(); }
  }
  async create(proposal) {
    return this.withOrganization(proposal.orgId, async (client) => {
      const result = await client.query(`INSERT INTO ai_proposals (id, org_id, project_id, risk_level, plain_explanation, diff_payload, sast_passed, rls_passed, smoke_passed, status, estimated_cost_usd, base_hashes) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12::jsonb) RETURNING *`, [proposal.id, proposal.orgId, proposal.projectId, proposal.riskLevel, proposal.plainExplanation, JSON.stringify(proposal), Boolean(proposal.sastReport?.passed), Boolean(proposal.rlsVerified), Boolean(proposal.smokePassed), proposal.status ?? 'pending', Number(proposal.estimatedCostUsd ?? 0), JSON.stringify(proposal.baseHashes ?? {})]);
      return mapProposal(result.rows[0]);
    });
  }
  async get(orgId, proposalId) {
    if (!isUuid(orgId) || !isUuid(proposalId)) return null;
    return this.withOrganization(orgId, async (client) => {
      const result = await client.query('SELECT * FROM ai_proposals WHERE org_id = $1 AND id = $2', [orgId, proposalId]);
      return mapProposal(result.rows[0]);
    });
  }
  async approve(orgId, proposalId, approvedBy, expectedRevision = null) {
    if (!isUuid(orgId) || !isUuid(proposalId)) throw notFoundError('Propuesta no encontrada');
    return this.withOrganization(orgId, async (client) => {
      const values = [orgId, proposalId, approvedBy];
      const condition = expectedRevision == null ? '' : ` AND revision = $${values.push(expectedRevision)}`;
      const result = await client.query(`UPDATE ai_proposals SET status = 'approved', approved_by = $3, revision = revision + 1 WHERE org_id = $1 AND id = $2${condition} RETURNING *`, values);
      if (!result.rows[0]) throw Object.assign(new Error('Conflicto de revisión de propuesta.'), { code: 'PROPOSAL_REVISION_CONFLICT', statusCode: 409 });
      return mapProposal(result.rows[0]);
    });
  }
}
