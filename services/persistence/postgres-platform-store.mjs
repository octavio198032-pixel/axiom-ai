import { serializeWorkflow } from '../../src/modules/agent-orchestration/infrastructure/workflow-store.mjs';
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

function mapProject(row) {
  if (!row) return null;
  return {
    id: row.id,
    orgId: row.org_id,
    name: row.name,
    activeBranch: row.active_branch,
    repoUrl: row.repo_url,
    owner: row.created_by,
    riskLevel: 'low',
    status: 'active',
    criticalFindings: 0,
    lastAuditAt: null,
    pipelineStatus: 'not_configured',
    createdAt: row.created_at,
    updatedAt: row.created_at,
  };
}

function mapWorkflow(row) {
  if (!row) return null;
  return {
    id: row.id,
    organizationId: row.org_id,
    projectId: row.project_id,
    createdBy: row.created_by,
    goal: row.goal,
    mode: row.mode,
    status: row.status,
    repairAttempts: row.repair_attempts,
    validationRounds: row.validation_rounds,
    costUsd: Number(row.cost_usd),
    stopReason: row.stop_reason,
    limits: row.limits,
    tasks: row.tasks,
    stateMachine: row.state_machine,
    audit: row.audit,
    findings: row.findings,
    artifacts: row.artifacts,
    lastValidation: row.last_validation,
    contractValidation: row.contract_validation,
    approvedActions: row.approved_actions,
    createdAt: row.created_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    updatedAt: row.updated_at,
  };
}

function stableProjectId(orgId, projectId) {
  const digest = crypto.createHash('sha256').update(`${orgId}:${projectId}`).digest('hex').slice(0, 32).split('');
  digest[12] = '5';
  digest[16] = ((parseInt(digest[16], 16) & 0x3) | 0x8).toString(16);
  return `${digest.slice(0, 8).join('')}-${digest.slice(8, 12).join('')}-${digest.slice(12, 16).join('')}-${digest.slice(16, 20).join('')}-${digest.slice(20).join('')}`;
}

export class PostgresPlatformStore {
  constructor(pool) {
    if (!pool) throw new Error('PostgresPlatformStore requiere un pool.');
    this.pool = pool;
    this.workflowSaveQueues = new Map();
  }

  async save(workflow) {
    const snapshot = serializeWorkflow(workflow);
    const key = `${snapshot.organizationId}:${snapshot.id}`;
    const previous = this.workflowSaveQueues.get(key) ?? Promise.resolve();
    const pending = previous.catch(() => {}).then(() => this.createOrUpdateWorkflow(snapshot));
    this.workflowSaveQueues.set(key, pending);
    try {
      return await pending;
    } finally {
      if (this.workflowSaveQueues.get(key) === pending) this.workflowSaveQueues.delete(key);
    }
  }

  async get(workflowId, organizationId) {
    if (!organizationId) throw new Error('organizationId es obligatorio para leer un workflow.');
    return this.getWorkflow(organizationId, workflowId);
  }

  async getOrCreateProject(orgId, project = {}, createdBy = null) {
    const projectId = project.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(project.id))
      ? project.id
      : stableProjectId(orgId, project.id ?? 'default-project');
    const row = await this.withOrganization(orgId, async (client) => {
      const result = await client.query(
        `INSERT INTO projects (id, org_id, name, active_branch, repo_url, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, repo_url = EXCLUDED.repo_url
         WHERE projects.org_id = EXCLUDED.org_id
         RETURNING *`,
        [projectId, orgId, project.name ?? (project.id === 'default-project' ? 'AXIOM Core Workspace' : project.id ?? 'AXIOM Workspace'), project.activeBranch ?? 'main', project.repoUrl ?? null, createdBy ?? project.owner ?? null],
      );
      if (!result.rows[0]) throw new Error('El proyecto indicado no pertenece al tenant autenticado.');
      return result.rows[0];
    });
    return mapProject(row);
  }

  async listProjects(orgId) {
    return this.withOrganization(orgId, async (client) => {
      const result = await client.query(`SELECT * FROM projects WHERE org_id = $1 ORDER BY created_at ASC LIMIT 500`, [orgId]);
      return result.rows.map(mapProject);
    });
  }

  async createOrUpdateWorkflow(workflow) {
    const projectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(workflow.projectId ?? ''))
      ? workflow.projectId
      : null;
    const row = await this.withOrganization(workflow.organizationId, async (client) => {
      const result = await client.query(
        `INSERT INTO workflows (
           id, org_id, project_id, created_by, goal, mode, status,
           repair_attempts, validation_rounds, cost_usd, stop_reason,
           limits, tasks, state_machine, audit, findings, artifacts,
           last_validation, contract_validation, approved_actions,
           started_at, completed_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
                   $12::jsonb, $13::jsonb, $14::jsonb, $15::jsonb, $16::jsonb,
                   $17::jsonb, $18::jsonb, $19::jsonb, $20, $21, $22)
         ON CONFLICT (id) DO UPDATE SET
           project_id = EXCLUDED.project_id, created_by = EXCLUDED.created_by,
           goal = EXCLUDED.goal, mode = EXCLUDED.mode, status = EXCLUDED.status,
           repair_attempts = EXCLUDED.repair_attempts, validation_rounds = EXCLUDED.validation_rounds,
           cost_usd = EXCLUDED.cost_usd, stop_reason = EXCLUDED.stop_reason,
           limits = EXCLUDED.limits, tasks = EXCLUDED.tasks, state_machine = EXCLUDED.state_machine,
           audit = EXCLUDED.audit, findings = EXCLUDED.findings, artifacts = EXCLUDED.artifacts,
           last_validation = EXCLUDED.last_validation, contract_validation = EXCLUDED.contract_validation,
           approved_actions = EXCLUDED.approved_actions, started_at = EXCLUDED.started_at,
           completed_at = EXCLUDED.completed_at
         RETURNING *`,
        [workflow.id, workflow.organizationId, projectId, workflow.createdBy ?? null, workflow.goal, workflow.mode, workflow.status,
          workflow.repairAttempts ?? 0, workflow.validationRounds ?? 0, Number(workflow.costUsd ?? 0), workflow.stopReason ?? null,
          JSON.stringify(workflow.limits ?? {}), JSON.stringify(workflow.tasks?.list?.() ?? workflow.tasks ?? []),
          JSON.stringify(workflow.stateMachine ?? {}), JSON.stringify(workflow.audit ?? []), JSON.stringify(workflow.findings ?? []),
          JSON.stringify(workflow.artifacts ?? []), workflow.lastValidation ? JSON.stringify(workflow.lastValidation) : null,
          workflow.contractValidation ? JSON.stringify(workflow.contractValidation) : null, JSON.stringify(workflow.approvedActions ?? []),
          workflow.startedAt ?? null, workflow.completedAt ?? null],
      );
      return result.rows[0];
    });
    return mapWorkflow(row);
  }

  async getWorkflow(orgId, workflowId) {
    return this.withOrganization(orgId, async (client) => {
      const result = await client.query(`SELECT * FROM workflows WHERE org_id = $1 AND id = $2 LIMIT 1`, [orgId, workflowId]);
      return mapWorkflow(result.rows[0]);
    });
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

  async saveEngineTask(task) {
    await this.withOrganization(task.orgId, async (client) => {
      const result = await client.query(
        `INSERT INTO engine_tasks (id, org_id, project_id, created_by, target, domain, prompt, state, skills, approvals_required, capability_plan, verification, execution, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11::jsonb, $12::jsonb, $13::jsonb, $14, $15)
         ON CONFLICT (id) DO UPDATE SET
           state = EXCLUDED.state, domain = EXCLUDED.domain, skills = EXCLUDED.skills,
           approvals_required = EXCLUDED.approvals_required, capability_plan = EXCLUDED.capability_plan,
           verification = EXCLUDED.verification, execution = EXCLUDED.execution, updated_at = EXCLUDED.updated_at
         WHERE engine_tasks.org_id = EXCLUDED.org_id
         RETURNING id`,
        [task.id, task.orgId, task.projectId, task.userId, task.target, task.domain ?? task.target, task.prompt, task.state,
          JSON.stringify(task.skills), JSON.stringify(task.approvalsRequired), JSON.stringify(task.capabilityPlan ?? null),
          JSON.stringify(task.verification ?? null), JSON.stringify(task.execution ?? null), task.createdAt, task.updatedAt],
      );
      if (!result.rows.length) throw new Error('No se pudo guardar la tarea en el tenant solicitado.');

      for (const event of task.events ?? []) {
        await client.query(
          `INSERT INTO engine_task_events (id, org_id, task_id, event_type, metadata, created_at)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6) ON CONFLICT (id) DO NOTHING`,
          [event.id, task.orgId, task.id, event.type, JSON.stringify(event.metadata ?? {}), event.at],
        );
      }

      await client.query('DELETE FROM generated_artifacts WHERE org_id = $1 AND task_id = $2', [task.orgId, task.id]);
      for (const artifact of task.artifacts ?? []) {
        await client.query(
          `INSERT INTO generated_artifacts (org_id, task_id, file_path, content, sha256)
           VALUES ($1, $2, $3, $4, $5)`,
          [task.orgId, task.id, artifact.path, artifact.content, artifact.sha256],
        );
      }
    });
    return this.getEngineTask(task.orgId, task.id);
  }

  async getEngineTask(orgId, taskId) {
    if (!orgId) throw new Error('organizationId es obligatorio para leer una tarea.');
    return this.withOrganization(orgId, async (client) => {
      const { rows } = await client.query('SELECT * FROM engine_tasks WHERE org_id = $1 AND id = $2 LIMIT 1', [orgId, taskId]);
      const row = rows[0];
      if (!row) return null;
      const events = await client.query('SELECT id, event_type, metadata, created_at FROM engine_task_events WHERE org_id = $1 AND task_id = $2 ORDER BY created_at, id', [orgId, taskId]);
      const artifacts = await client.query('SELECT file_path, content, sha256 FROM generated_artifacts WHERE org_id = $1 AND task_id = $2 ORDER BY file_path', [orgId, taskId]);
      return {
        id: row.id, orgId: row.org_id, userId: row.created_by, projectId: row.project_id,
        target: row.target, domain: row.domain, prompt: row.prompt, state: row.state,
        capabilityPlan: row.capability_plan, verification: row.verification, execution: row.execution,
        skills: row.skills, approvalsRequired: row.approvals_required,
        createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(),
        events: events.rows.map((event) => ({ id: event.id, type: event.event_type, metadata: event.metadata, at: event.created_at.toISOString() })),
        artifacts: artifacts.rows.map((artifact) => ({ path: artifact.file_path, content: artifact.content, sha256: artifact.sha256 })),
      };
    });
  }
}
