import { normalizeMoney } from '../../src/modules/budget/domain/money.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertUuid(value, name) {
  if (typeof value !== 'string' || !UUID_RE.test(value)) throw new Error(`${name} inválido.`);
}

function mapReservation(row) {
  if (!row) return null;
  return {
    reserved: row.reserved === true,
    reservationId: row.reservation_id,
    operationId: row.operation_id,
    amountUsd: row.amount_usd == null ? null : normalizeMoney(String(row.amount_usd)),
    expiresAt: row.expires_at ?? null,
    reason: row.reason,
    status: row.status ?? (row.reserved ? 'reserved' : 'rejected'),
    actualCostUsd: row.actual_cost_usd == null ? null : normalizeMoney(String(row.actual_cost_usd)),
    releasedAmountUsd: row.released_amount_usd == null ? null : normalizeMoney(String(row.released_amount_usd)),
    ledgerId: row.ledger_id ?? null,
  };
}

export class PostgresBudgetRepository {
  constructor(pool) {
    if (!pool) throw new Error('PostgresBudgetRepository requiere un pool.');
    this.pool = pool;
  }

  async withOrganization(orgId, callback) {
    assertUuid(orgId, 'orgId');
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

  async reserveBudget(orgId, { reservationId, operationId, amountUsd, ttlSeconds = 900, metadata = {} } = {}) {
    assertUuid(reservationId, 'reservationId');
    assertUuid(operationId, 'operationId');
    const amount = normalizeMoney(String(amountUsd), { allowZero: false });
    if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 3600) throw new Error('ttlSeconds inválido.');
    return this.withOrganization(orgId, async client => {
      const result = await client.query(
        `SELECT * FROM reserve_budget_lifecycle($1, $2, $3, $4::numeric, $5, $6::jsonb)`,
        [orgId, reservationId, operationId, amount, ttlSeconds, JSON.stringify(metadata)],
      );
      return mapReservation(result.rows[0]);
    });
  }

  async consumeReservation(orgId, { reservationId, operationId, actualCostUsd, tokensUsed = 0, provider = 'unknown', model = 'unknown' } = {}) {
    assertUuid(reservationId, 'reservationId');
    assertUuid(operationId, 'operationId');
    const actual = normalizeMoney(String(actualCostUsd));
    if (!Number.isInteger(tokensUsed) || tokensUsed < 0) throw new Error('tokensUsed inválido.');
    return this.withOrganization(orgId, async client => {
      const result = await client.query(
        `SELECT * FROM consume_budget_reservation($1, $2, $3, $4::numeric, $5, $6, $7)`,
        [orgId, reservationId, operationId, actual, tokensUsed, provider, model],
      );
      return mapReservation(result.rows[0]);
    });
  }

  async releaseReservation(orgId, { reservationId, reason = 'released' } = {}) {
    assertUuid(reservationId, 'reservationId');
    return this.withOrganization(orgId, async client => {
      const result = await client.query(
        `SELECT * FROM release_budget_reservation($1, $2, $3)`,
        [orgId, reservationId, reason],
      );
      const row = result.rows[0];
      return { status: row.status, releasedAmountUsd: normalizeMoney(String(row.released_amount_usd)), reason: row.reason };
    });
  }

  async expireReservations({ limit = 100 } = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('limit inválido.');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(`SELECT * FROM expire_budget_reservations($1)`, [limit]);
      await client.query('COMMIT');
      return { expiredCount: Number(result.rows[0]?.expired_count ?? 0), reservationIds: result.rows[0]?.reservation_ids ?? [] };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  async reconcileOrphanedOperations({ staleSeconds = 1800, limit = 100 } = {}) {
    if (!Number.isInteger(staleSeconds) || staleSeconds < 1 || staleSeconds > 86400) throw new Error('staleSeconds inválido.');
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('limit inválido.');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(`SELECT * FROM reconcile_orphaned_ai_operations($1, $2)`, [staleSeconds, limit]);
      await client.query('COMMIT');
      return { reconciledCount: Number(result.rows[0]?.reconciled_count ?? 0), operationIds: result.rows[0]?.operation_ids ?? [] };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  async claimOutbox({ orgId = null, limit = 100, leaseSeconds = 60 } = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('limit inválido.');
    if (!Number.isInteger(leaseSeconds) || leaseSeconds < 1 || leaseSeconds > 3600) throw new Error('leaseSeconds inválido.');
    if (orgId) assertUuid(orgId, 'orgId');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      if (orgId) await client.query(`SELECT set_config('app.current_org_id', $1, true)`, [orgId]);
      const values = [limit, leaseSeconds];
      const organizationClause = orgId ? ' AND org_id = $3' : '';
      if (orgId) values.push(orgId);
      const result = await client.query(
        `WITH candidates AS (
           SELECT id FROM event_outbox
            WHERE status = 'pending' AND available_at <= now()${organizationClause}
            ORDER BY created_at LIMIT $1 FOR UPDATE SKIP LOCKED
         )
         UPDATE event_outbox e
            SET status = 'processing', attempts = attempts + 1,
                available_at = now() + make_interval(secs => $2)
           FROM candidates c WHERE e.id = c.id
         RETURNING e.*`,
        values,
      );
      await client.query('COMMIT');
      return result.rows;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  async markOutbox(eventId, { orgId = null, published = true, error = null } = {}) {
    assertUuid(eventId, 'eventId');
    if (orgId) assertUuid(orgId, 'orgId');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      if (orgId) await client.query(`SELECT set_config('app.current_org_id', $1, true)`, [orgId]);
      const result = await client.query(
        `UPDATE event_outbox
            SET status = $2,
                published_at = CASE WHEN $2 = 'published' THEN now() ELSE published_at END,
                last_error = $3,
                available_at = CASE WHEN $2 = 'failed' THEN now() + interval '1 minute' ELSE available_at END
          WHERE id = $1${orgId ? ' AND org_id = $4' : ''}
        RETURNING id, status, attempts, published_at, last_error`,
        orgId
          ? [eventId, published ? 'published' : 'failed', error ? String(error).slice(0, 1000) : null, orgId]
          : [eventId, published ? 'published' : 'failed', error ? String(error).slice(0, 1000) : null],
      );
      await client.query('COMMIT');
      return result.rows[0] ?? null;
    } catch (queryError) {
      await client.query('ROLLBACK').catch(() => {});
      throw queryError;
    } finally {
      client.release();
    }
  }

  async getBudgetUsage(orgId, { from, to } = {}) {
    return this.withOrganization(orgId, async client => {
      const result = await client.query(
        `SELECT
           COALESCE((SELECT SUM(amount_usd - released_amount_usd) FROM budget_reservations
             WHERE org_id = $1 AND status = 'reserved' AND expires_at > now()), 0) AS reserved_usd,
           COALESCE((SELECT SUM(cost_usd) FROM credit_ledger
             WHERE org_id = $1 AND ($2::timestamptz IS NULL OR created_at >= $2)
               AND ($3::timestamptz IS NULL OR created_at < $3)), 0) AS consumed_usd,
           COALESCE((SELECT SUM(released_amount_usd) FROM budget_reservations
             WHERE org_id = $1 AND released_at IS NOT NULL
               AND ($2::timestamptz IS NULL OR released_at >= $2)
               AND ($3::timestamptz IS NULL OR released_at < $3)), 0) AS released_usd,
           COALESCE((SELECT COUNT(*) FROM budget_reservations
             WHERE org_id = $1 AND status = 'expired'
               AND ($2::timestamptz IS NULL OR expired_at >= $2)
               AND ($3::timestamptz IS NULL OR expired_at < $3)), 0) AS expired_count`,
        [orgId, from ?? null, to ?? null],
      );
      const row = result.rows[0];
      return {
        reservedUsd: normalizeMoney(String(row.reserved_usd)),
        consumedUsd: normalizeMoney(String(row.consumed_usd)),
        releasedUsd: normalizeMoney(String(row.released_usd)),
        expiredCount: Number(row.expired_count),
      };
    });
  }
}
