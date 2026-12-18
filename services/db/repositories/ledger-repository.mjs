import crypto from 'node:crypto';

const mapEntry = (row) => ({
  id: row.id, orgId: row.org_id, projectId: row.project_id, proposalId: row.proposal_id,
  featureName: row.feature_name, modelName: row.model_name, tokensUsed: row.tokens_used,
  costUsd: Number(row.cost_usd), isRegressionWaiver: row.is_regression_waiver, createdAt: row.created_at,
});

export class PostgresLedgerRepository {
  constructor(pool) { if (!pool) throw new Error('PostgresLedgerRepository requiere un pool.'); this.pool = pool; }
  async withOrg(orgId, fn) {
    const client = await this.pool.connect();
    try { await client.query('BEGIN'); await client.query("SELECT set_config('app.current_org_id', $1, true)", [orgId]); const result = await fn(client); await client.query('COMMIT'); return result; }
    catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; } finally { client.release(); }
  }
  async recordUsage({ orgId, projectId, proposalId = null, featureName, modelName = 'claude-3-5-sonnet', tokensUsed = 0, costUsd = 0, isRegressionWaiver = false }) {
    return this.withOrg(orgId, async (client) => {
      const result = await client.query(`INSERT INTO credit_ledger (id, org_id, project_id, proposal_id, feature_name, model_name, tokens_used, cost_usd, is_regression_waiver) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, [crypto.randomUUID(), orgId, projectId, proposalId, featureName, modelName, tokensUsed, isRegressionWaiver ? 0 : Number(costUsd), isRegressionWaiver]);
      return mapEntry(result.rows[0]);
    });
  }
  async getSummary(orgId, dailyLimitUsd = 25) {
    return this.withOrg(orgId, async (client) => {
      const result = await client.query('SELECT * FROM credit_ledger WHERE org_id = $1 ORDER BY created_at, id', [orgId]);
      const entries = result.rows.map(mapEntry);
      const totalSpentUsd = entries.reduce((sum, item) => sum + item.costUsd, 0);
      return { dailyLimitUsd, totalSpentUsd: Number(totalSpentUsd.toFixed(4)), remainingUsd: Number(Math.max(0, dailyLimitUsd - totalSpentUsd).toFixed(4)), waivedRegressionsCount: entries.filter((item) => item.isRegressionWaiver).length, entries };
    });
  }
}
