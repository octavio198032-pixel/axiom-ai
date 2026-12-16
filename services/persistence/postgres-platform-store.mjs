import crypto from 'node:crypto';

function mapBudget(row) {
  if (!row) return null;
  return {
    monthlyBudgetUsd: Number(row.monthly_budget_usd),
    dailyBudgetUsd: Number(row.daily_budget_usd),
    maxOperationCostUsd: Number(row.max_operation_cost_usd),
    requireApprovalAboveUsd: Number(row.require_approval_above_usd),
    allowedProviders: row.allowed_providers,
    blockedModels: row.blocked_models,
    alertThresholds: row.alert_thresholds,
    updatedAt: row.updated_at,
  };
}

function mapOperation(row) {
  if (!row) return null;
  return {
    operationId: row.operation_id,
    orgId: row.org_id,
    userId: row.user_id,
    projectId: row.project_id,
    task: row.task,
    action: row.action,
    status: row.status,
    provider: row.provider,
    model: row.model,
    usage: {
      inputTokens: row.input_tokens,
      outputTokens: row.output_tokens,
      estimatedCostUsd: Number(row.estimated_cost_usd),
    },
    routing: row.routing,
    text: row.result_text,
    errorCode: row.error_code,
    createdAt: row.created_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    updatedAt: row.updated_at,
  };
}

function mapNotification(row) {
  return {
    id: row.id,
    orgId: row.org_id,
    userId: row.user_id,
    projectId: row.project_id,
    operationId: row.operation_id,
    type: row.type,
    severity: row.severity,
    title: row.title,
    message: row.message,
    read: row.read,
    readAt: row.read_at,
    metadata: row.metadata,
    createdAt: row.created_at,
  };
}

export class PostgresPlatformStore {
  constructor(pool) {
    if (!pool) throw new Error('PostgresPlatformStore requiere un pool.');
    this.pool = pool;
  }

  async withOrganization(orgId, callback) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_org_id', $1, true)`, [orgId]);
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  async getBudget(orgId) {
    const row = await this.withOrganization(orgId, async (client) => {
      const result = await client.query(
        `INSERT INTO budgets (org_id)
         VALUES ($1)
         ON CONFLICT (org_id) DO UPDATE SET org_id = EXCLUDED.org_id
         RETURNING *`,
        [orgId],
      );
      return result.rows[0];
    });
    return mapBudget(row);
  }

  async updateBudget(orgId, patch, updatedBy = null) {
    const row = await this.withOrganization(orgId, async (client) => {
      const result = await client.query(
        `INSERT INTO budgets (
           org_id, monthly_budget_usd, daily_budget_usd,
           max_operation_cost_usd, require_approval_above_usd,
           allowed_providers, blocked_models, updated_by
         )
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)
         ON CONFLICT (org_id) DO UPDATE SET
           monthly_budget_usd = EXCLUDED.monthly_budget_usd,
           daily_budget_usd = EXCLUDED.daily_budget_usd,
           max_operation_cost_usd = EXCLUDED.max_operation_cost_usd,
           require_approval_above_usd = EXCLUDED.require_approval_above_usd,
           allowed_providers = EXCLUDED.allowed_providers,
           blocked_models = EXCLUDED.blocked_models,
           updated_by = EXCLUDED.updated_by
         RETURNING *`,
        [
          orgId,
          patch.monthlyBudgetUsd,
          patch.dailyBudgetUsd,
          patch.maxOperationCostUsd,
          patch.requireApprovalAboveUsd,
          JSON.stringify(patch.allowedProviders),
          JSON.stringify(patch.blockedModels),
          updatedBy,
        ],
      );
      return result.rows[0];
    });
    return mapBudget(row);
  }

  async createOperation(operation) {
    const projectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(operation.projectId ?? ''))
      ? operation.projectId
      : null;
    return this.withOrganization(operation.orgId, async (client) => {
      const result = await client.query(
        `INSERT INTO ai_operations (
           operation_id, org_id, user_id, project_id, task, action, status
         )
         VALUES ($1, $2, $3, NULLIF($4, '')::uuid, $5, $6, $7)
         RETURNING *`,
        [operation.operationId, operation.orgId, operation.userId, projectId, operation.task, operation.action ?? null, operation.status],
      );
      return mapOperation(result.rows[0]);
    });
  }

  async updateOperation(operation) {
    return this.withOrganization(operation.orgId, async (client) => {
      const result = await client.query(
        `UPDATE ai_operations
         SET status = $2,
             provider = $3,
             model = $4,
             input_tokens = $5,
             output_tokens = $6,
             estimated_cost_usd = $7,
             fallback_used = $8,
             routing = $9::jsonb,
             result_text = $10,
             error_code = $11,
             completed_at = $12
         WHERE operation_id = $1
         RETURNING *`,
        [
          operation.operationId,
          operation.status,
          operation.provider ?? null,
          operation.model ?? null,
          Number(operation.usage?.inputTokens ?? 0),
          Number(operation.usage?.outputTokens ?? 0),
          Number(operation.usage?.estimatedCostUsd ?? 0),
          Boolean(operation.routing?.fallbackUsed),
          JSON.stringify(operation.routing ?? {}),
          operation.text ?? null,
          operation.errorCode ?? null,
          operation.completedAt ?? null,
        ],
      );
      return mapOperation(result.rows[0]);
    });
  }

  async getOperation(orgId, operationId) {
    return this.withOrganization(orgId, async (client) => {
      const result = await client.query(
        `SELECT * FROM ai_operations WHERE operation_id = $1 LIMIT 1`,
        [operationId],
      );
      return mapOperation(result.rows[0]);
    });
  }

  async listOperations(orgId, filters = {}) {
    return this.withOrganization(orgId, async (client) => {
      const values = [orgId];
      const clauses = ['org_id = $1'];
      for (const [column, value] of [['provider', filters.provider], ['project_id', filters.projectId], ['user_id', filters.userId]]) {
        if (value) {
          values.push(value);
          clauses.push(`${column} = $${values.length}`);
        }
      }
      values.push(Math.min(Number(filters.limit ?? 100), 500));
      const result = await client.query(
        `SELECT * FROM ai_operations WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC LIMIT $${values.length}`,
        values,
      );
      return result.rows.map(mapOperation);
    });
  }

  async addNotification(orgId, notification) {
    return this.withOrganization(orgId, async (client) => {
      const result = await client.query(
        `INSERT INTO notifications (id, org_id, type, severity, title, message, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
         RETURNING *`,
        [crypto.randomUUID(), orgId, notification.type, notification.severity ?? 'info', notification.title, notification.message, JSON.stringify(notification.metadata ?? {})],
      );
      return mapNotification(result.rows[0]);
    });
  }

  async listNotifications(orgId, limit = 100) {
    return this.withOrganization(orgId, async (client) => {
      const result = await client.query(
        `SELECT * FROM notifications
         WHERE org_id = $1
         ORDER BY created_at DESC
         LIMIT $2`,
        [orgId, Math.min(Number(limit), 500)],
      );
      return result.rows.map(mapNotification);
    });
  }

  async markNotificationsRead(orgId) {
    return this.withOrganization(orgId, async (client) => {
      const result = await client.query(
        `UPDATE notifications
         SET read = true, read_at = COALESCE(read_at, now())
         WHERE org_id = $1 AND read = false
         RETURNING *`,
        [orgId],
      );
      return result.rows.map(mapNotification);
    });
  }
}
