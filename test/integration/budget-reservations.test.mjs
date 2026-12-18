import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import pg from 'pg';
import { PostgresBudgetRepository } from '../../services/persistence/postgres-budget-repository.mjs';

const databaseUrl = process.env.DATABASE_URL;
const { Pool } = pg;

async function createFixtures(pool) {
  const orgId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const projectId = crypto.randomUUID();
  const operationId = crypto.randomUUID();
  const email = `budget-${crypto.randomUUID()}@test.local`;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.bootstrap', 'true', true)");
    await client.query("INSERT INTO organizations (id, name) VALUES ($1, $2)", [orgId, 'Budget integration']);
    await client.query("INSERT INTO users (id, email, display_name, password_hash) VALUES ($1, $2, $3, $4)", [userId, email, 'Budget Test', 'fixture']);
    await client.query("SELECT set_config('app.current_org_id', $1, true)", [orgId]);
    await client.query("INSERT INTO org_members (org_id, user_id, org_role) VALUES ($1, $2, 'developer')", [orgId, userId]);
    await client.query("INSERT INTO projects (id, org_id, name, created_by) VALUES ($1, $2, $3, $4)", [projectId, orgId, 'Budget Project', userId]);
    await client.query("INSERT INTO ai_operations (operation_id, org_id, user_id, project_id, task, status) VALUES ($1, $2, $3, $4, 'budget-test', 'running')", [operationId, orgId, userId, projectId]);
    await client.query("INSERT INTO budgets (org_id, monthly_budget_usd, daily_budget_usd, max_operation_cost_usd, require_approval_above_usd) VALUES ($1, '100', '10', '10', '100')", [orgId]);
    await client.query('COMMIT');
    return { orgId, userId, projectId, operationId };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function cleanup(pool, { orgId }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_org_id', $1, true)", [orgId]);
    await client.query('DELETE FROM organizations WHERE id = $1', [orgId]);
    await client.query('COMMIT');
  } catch {
    await client.query('ROLLBACK').catch(() => {});
  } finally {
    client.release();
  }
}

async function insertOperation(pool, { orgId, projectId, operationId, task }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_org_id', $1, true)", [orgId]);
    await client.query(
      "INSERT INTO ai_operations (operation_id, org_id, project_id, task, status) VALUES ($1, $2, $3, $4, 'running')",
      [operationId, orgId, projectId, task],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function insertOrphanOperation(pool, { orgId, projectId, operationId }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_org_id', $1, true)", [orgId]);
    await client.query(
      "INSERT INTO ai_operations (operation_id, org_id, project_id, task, status, created_at, started_at) VALUES ($1, $2, $3, 'orphan-test', 'running', now() - interval '1 hour', now() - interval '1 hour')",
      [operationId, orgId, projectId],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

test('reservas PostgreSQL soportan concurrencia, liquidación idempotente, liberación y expiración', { skip: !databaseUrl }, async (t) => {
  const pool = new Pool({ connectionString: databaseUrl, max: 8 });
  const fixtures = await createFixtures(pool);
  t.after(async () => { await cleanup(pool, fixtures); await pool.end(); });
  const repository = new PostgresBudgetRepository(pool);

  const concurrentOperationA = crypto.randomUUID();
  const concurrentOperationB = crypto.randomUUID();
  for (const operationId of [concurrentOperationA, concurrentOperationB]) {
    await insertOperation(pool, { orgId: fixtures.orgId, projectId: fixtures.projectId, operationId, task: 'concurrency-test' });
  }

  const [first, second] = await Promise.all([
    repository.reserveBudget(fixtures.orgId, { reservationId: crypto.randomUUID(), operationId: concurrentOperationA, amountUsd: '6', ttlSeconds: 900 }),
    repository.reserveBudget(fixtures.orgId, { reservationId: crypto.randomUUID(), operationId: concurrentOperationB, amountUsd: '6', ttlSeconds: 900 }),
  ]);
  assert.equal([first.reserved, second.reserved].filter(Boolean).length, 1);

  const winner = first.reserved ? first : second;
  const winnerOperationId = first.reserved ? concurrentOperationA : concurrentOperationB;
  const duplicate = await repository.reserveBudget(fixtures.orgId, { reservationId: crypto.randomUUID(), operationId: winnerOperationId, amountUsd: '6', ttlSeconds: 900 });
  assert.equal(duplicate.reason, 'already_reserved');

  const settled = await repository.consumeReservation(fixtures.orgId, {
    reservationId: winner.reservationId,
    operationId: winnerOperationId,
    actualCostUsd: '4.25',
    tokensUsed: 42,
    provider: 'fixture',
    model: 'fixture-model',
  });
  assert.equal(settled.status, 'consumed');
  assert.equal(settled.actualCostUsd, '4.25');
  assert.equal(settled.releasedAmountUsd, '1.75');
  const settledAgain = await repository.consumeReservation(fixtures.orgId, {
    reservationId: winner.reservationId,
    operationId: winnerOperationId,
    actualCostUsd: '4.25',
    tokensUsed: 42,
    provider: 'fixture',
    model: 'fixture-model',
  });
  assert.equal(settledAgain.reason, 'already_settled');

  const releaseOperationId = crypto.randomUUID();
  await insertOperation(pool, { orgId: fixtures.orgId, projectId: fixtures.projectId, operationId: releaseOperationId, task: 'release-test' });
  const toRelease = await repository.reserveBudget(fixtures.orgId, { reservationId: crypto.randomUUID(), operationId: releaseOperationId, amountUsd: '2', ttlSeconds: 900 });
  const released = await repository.releaseReservation(fixtures.orgId, { reservationId: toRelease.reservationId, reason: 'provider_failed' });
  assert.equal(released.status, 'released');
  assert.equal(released.releasedAmountUsd, '2');
  assert.equal((await repository.releaseReservation(fixtures.orgId, { reservationId: toRelease.reservationId })).status, 'released');

  const expiredOperationId = crypto.randomUUID();
  await insertOperation(pool, { orgId: fixtures.orgId, projectId: fixtures.projectId, operationId: expiredOperationId, task: 'expire-test' });
  const expiring = await repository.reserveBudget(fixtures.orgId, { reservationId: crypto.randomUUID(), operationId: expiredOperationId, amountUsd: '1', ttlSeconds: 1 });
  await new Promise(resolve => setTimeout(resolve, 1100));
  const expired = await repository.expireReservations({ limit: 100 });
  assert.equal(expired.reservationIds.includes(expiring.reservationId), true);

  const usage = await repository.getBudgetUsage(fixtures.orgId);
  assert.equal(usage.consumedUsd, '4.25');

  const orphanOperationId = crypto.randomUUID();
  await insertOrphanOperation(pool, { orgId: fixtures.orgId, projectId: fixtures.projectId, operationId: orphanOperationId });
  const reconciled = await repository.reconcileOrphanedOperations({ staleSeconds: 60, limit: 100 });
  assert.equal(reconciled.operationIds.includes(orphanOperationId), true);

  const events = await repository.claimOutbox({ orgId: fixtures.orgId, limit: 100 });
  const eventTypes = events.map(event => event.event_type).sort();
  assert.equal(eventTypes.includes('budget.reservation.consumed'), true);
  assert.equal(eventTypes.includes('budget.reservation.released'), true);
  assert.equal(eventTypes.includes('budget.reservation.expired'), true);
  assert.equal(eventTypes.includes('ai.operation.reconciled'), true);
  for (const event of events) {
    const marked = await repository.markOutbox(event.id, { orgId: fixtures.orgId, published: true });
    assert.equal(marked.status, 'published');
  }
  assert.equal((await repository.claimOutbox({ orgId: fixtures.orgId, limit: 100 })).length, 0);
});
