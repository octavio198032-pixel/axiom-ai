import test from 'node:test';
import assert from 'node:assert/strict';
import { BudgetReconciliationService } from '../../services/budget/budget-reconciliation-service.mjs';

function fakeRepository(events) {
  const marked = [];
  return {
    marked,
    async expireReservations() {
      return { expiredCount: 2, reservationIds: ['r-1', 'r-2'] };
    },
    async reconcileOrphanedOperations() {
      return { reconciledCount: 1, operationIds: ['op-1'] };
    },
    async claimOutbox() {
      return events;
    },
    async markOutbox(id, options) {
      marked.push({ id, ...options });
      return { id, status: options.published ? 'published' : 'failed' };
    },
  };
}

test('BudgetReconciliationService publica eventos y devuelve el resumen del ciclo', async () => {
  const repository = fakeRepository([{ id: 'event-1', org_id: 'org-1', event_type: 'budget.reservation.consumed' }]);
  const published = [];
  const service = new BudgetReconciliationService({ repository, publish: async event => published.push(event) });

  const result = await service.runOnce();

  assert.deepEqual(result, {
    expiredCount: 2,
    expiredReservationIds: ['r-1', 'r-2'],
    reconciledCount: 1,
    reconciledOperationIds: ['op-1'],
    claimedCount: 1,
    publishedCount: 1,
    failedCount: 0,
  });
  assert.equal(published[0].id, 'event-1');
  assert.deepEqual(repository.marked, [{ id: 'event-1', orgId: 'org-1', published: true }]);
});

test('BudgetReconciliationService marca fallos para retry y continúa con los demás eventos', async () => {
  const repository = fakeRepository([
    { id: 'event-fail', org_id: 'org-1', event_type: 'first' },
    { id: 'event-ok', org_id: 'org-1', event_type: 'second' },
  ]);
  const service = new BudgetReconciliationService({
    repository,
    publish: async event => {
      if (event.id === 'event-fail') throw new Error('broker unavailable');
    },
    logger: { error() {} },
  });

  const result = await service.runOnce();

  assert.equal(result.claimedCount, 2);
  assert.equal(result.publishedCount, 1);
  assert.equal(result.failedCount, 1);
  assert.deepEqual(repository.marked, [
    { id: 'event-fail', orgId: 'org-1', published: false, error: 'broker unavailable' },
    { id: 'event-ok', orgId: 'org-1', published: true },
  ]);
});
