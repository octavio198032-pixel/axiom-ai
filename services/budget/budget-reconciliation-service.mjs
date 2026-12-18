export class BudgetReconciliationService {
  constructor({ repository, publish = async () => {}, logger = console } = {}) {
    if (!repository) throw new Error('BudgetReconciliationService requiere un repositorio.');
    this.repository = repository;
    this.publish = publish;
    this.logger = logger;
  }

  async runOnce({ reservationBatchSize = 100, orphanBatchSize = 100, staleSeconds = 1800, outboxBatchSize = 100 } = {}) {
    const expired = await this.repository.expireReservations({ limit: reservationBatchSize });
    const orphaned = await this.repository.reconcileOrphanedOperations({ staleSeconds, limit: orphanBatchSize });
    const events = await this.repository.claimOutbox({ limit: outboxBatchSize });
    let published = 0;
    let failed = 0;
    for (const event of events) {
      try {
        await this.publish(event);
        await this.repository.markOutbox(event.id, { orgId: event.org_id, published: true });
        published += 1;
      } catch (error) {
        failed += 1;
        this.logger.error?.({ eventId: event.id, error: error.message }, 'budget outbox publish failed');
        await this.repository.markOutbox(event.id, { orgId: event.org_id, published: false, error: error.message }).catch(() => {});
      }
    }
    return {
      expiredCount: expired.expiredCount,
      expiredReservationIds: expired.reservationIds,
      reconciledCount: orphaned.reconciledCount,
      reconciledOperationIds: orphaned.operationIds,
      claimedCount: events.length,
      publishedCount: published,
      failedCount: failed,
    };
  }
}
