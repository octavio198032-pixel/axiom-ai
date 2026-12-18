import { isUuid } from './uuid.mjs';
import crypto from 'node:crypto';


function toTask(row, artifacts = [], events = []) {
  if (!row) return null;
  const payload = row.payload ?? {};
  return {
    ...payload,
    id: row.id,
    orgId: row.org_id,
    userId: row.created_by,
    projectId: row.project_id,
    target: row.target,
    prompt: row.prompt,
    state: row.state,
    skills: row.skills,
    approvalsRequired: row.approvals_required,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    artifacts: artifacts.map(item => ({ path: item.file_path, content: item.content_ref, sha256: item.sha256 })),
    events: events.map(item => ({ id: item.id, type: item.event_type, at: item.created_at, metadata: item.metadata })),
  };
}

export class PostgresTaskRepository {
  constructor(pool) {
    if (!pool) throw new Error('PostgresTaskRepository requiere un pool.');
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

  async save(task, { expectedRevision = null } = {}) {
    if (!isUuid(task.id) || !isUuid(task.orgId) || !isUuid(task.userId)) throw new Error('La tarea no tiene UUIDs persistibles.');
    return this.withOrganization(task.orgId, async (client) => {
      // El FK exige un proyecto existente en la organización; uno ajeno/inexistente queda en NULL.
      let projectId = isUuid(task.projectId) ? task.projectId : '';
      if (projectId) {
        const owned = await client.query('SELECT 1 FROM projects WHERE id = $1 AND org_id = $2', [projectId, task.orgId]);
        if (!owned.rowCount) projectId = '';
      }
      const currentRevision = Number(task.revision ?? 1);
      const nextRevision = expectedRevision == null ? currentRevision : expectedRevision + 1;
      const update = await client.query(
        `INSERT INTO engine_tasks (id, org_id, project_id, created_by, target, prompt, state, skills, approvals_required, revision, payload)
         VALUES ($1, $2, NULLIF($3, '')::uuid, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           state = EXCLUDED.state, skills = EXCLUDED.skills, approvals_required = EXCLUDED.approvals_required,
           revision = EXCLUDED.revision, payload = EXCLUDED.payload, updated_at = now()
         WHERE engine_tasks.org_id = $2 AND engine_tasks.revision = $12
         RETURNING *`,
        [task.id, task.orgId, projectId, task.userId, task.target, task.prompt,
          task.state, JSON.stringify(task.skills ?? []), JSON.stringify(task.approvalsRequired ?? []), nextRevision,
          JSON.stringify({ ...task, revision: nextRevision, artifacts: undefined, events: undefined }), expectedRevision == null ? currentRevision : expectedRevision],
      );
      if (!update.rows[0]) throw Object.assign(new Error('Conflicto de revisión de tarea.'), { code: 'TASK_REVISION_CONFLICT', statusCode: 409 });
      await client.query('DELETE FROM generated_artifacts WHERE org_id = $1 AND task_id = $2', [task.orgId, task.id]);
      const artifactRows = [];
      for (const artifact of task.artifacts ?? []) {
        if (typeof artifact?.path !== 'string' || !artifact.path.trim()) {
          throw Object.assign(new Error('Artefacto sin ruta (path).'), { statusCode: 422 });
        }
        const contentRef = String(artifact.content ?? '');
        const sha256 = artifact.sha256 ?? crypto.createHash('sha256').update(contentRef).digest('hex');
        const inserted = await client.query(
          `INSERT INTO generated_artifacts (org_id, task_id, file_path, content_ref, sha256)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING file_path, content_ref, sha256`,
          [task.orgId, task.id, artifact.path, contentRef, sha256],
        );
        artifactRows.push(inserted.rows[0]);
      }
      await client.query('DELETE FROM engine_task_events WHERE org_id = $1 AND task_id = $2', [task.orgId, task.id]);
      const eventRows = [];
      for (const event of task.events ?? []) {
        const eventId = event.id ?? crypto.randomUUID();
        const inserted = await client.query(
          `INSERT INTO engine_task_events (id, org_id, task_id, event_type, metadata, created_at)
           VALUES ($1, $2, $3, $4, $5::jsonb, COALESCE($6::timestamptz, now()))
           RETURNING id, event_type, metadata, created_at`,
          [eventId, task.orgId, task.id, event.type ?? 'event', JSON.stringify(event.metadata ?? {}), event.at ?? null],
        );
        eventRows.push(inserted.rows[0]);
      }
      // Importante: devolver artefactos/eventos en formato de fila (file_path/event_type); el resultado se hidrata en memoria.
      return toTask(update.rows[0], artifactRows, eventRows);
    });
  }

  async get(orgId, taskId) {
    if (!isUuid(orgId) || !isUuid(taskId)) return null;
    return this.withOrganization(orgId, async (client) => {
      const task = await client.query('SELECT * FROM engine_tasks WHERE org_id = $1 AND id = $2', [orgId, taskId]);
      if (!task.rows[0]) return null;
      const [artifacts, events] = await Promise.all([
        client.query('SELECT file_path, content_ref, sha256 FROM generated_artifacts WHERE org_id = $1 AND task_id = $2 ORDER BY file_path', [orgId, taskId]),
        client.query('SELECT id, event_type, metadata, created_at FROM engine_task_events WHERE org_id = $1 AND task_id = $2 ORDER BY created_at, id', [orgId, taskId]),
      ]);
      return toTask(task.rows[0], artifacts.rows, events.rows);
    });
  }
}
