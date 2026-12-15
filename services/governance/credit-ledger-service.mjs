// services/governance/credit-ledger-service.mjs
import crypto from 'node:crypto';

export class CreditLedgerService {
  constructor() {
    this.entriesByOrg = new Map();
  }

  recordUsage({
    orgId,
    projectId,
    featureName,
    modelName = 'claude-3-5-sonnet',
    tokensUsed = 0,
    costUsd = 0,
    isRegressionWaiver = false,
  }) {
    const list = this.entriesByOrg.get(orgId) ?? [];
    const entry = {
      id: crypto.randomUUID(),
      orgId,
      projectId,
      featureName,
      modelName,
      tokensUsed,
      costUsd: isRegressionWaiver ? 0 : Number(costUsd),
      isRegressionWaiver,
      createdAt: new Date().toISOString(),
    };
    list.push(entry);
    this.entriesByOrg.set(orgId, list);
    return entry;
  }

  getSummary(orgId, dailyLimitUsd = 25.0) {
    const entries = this.entriesByOrg.get(orgId) ?? [];
    const totalSpentUsd = entries.reduce((acc, item) => acc + item.costUsd, 0);
    const waivedCount = entries.filter((e) => e.isRegressionWaiver).length;
    return {
      dailyLimitUsd,
      totalSpentUsd: Number(totalSpentUsd.toFixed(4)),
      remainingUsd: Number(Math.max(0, dailyLimitUsd - totalSpentUsd).toFixed(4)),
      waivedRegressionsCount: waivedCount,
      entries,
    };
  }
}
