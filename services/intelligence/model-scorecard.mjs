import crypto from 'node:crypto';

export class ModelScorecardService {
  constructor({ now = () => new Date() } = {}) { this.now = now; this.events = []; }
  record({ orgId, model, provider = 'unknown', taskType = 'general', success, testsPassed = 0, testsTotal = 0, costUsd = 0, latencyMs = 0, repairs = 0, regression = false } = {}) {
    if (!orgId || !model) throw new Error('orgId y model son obligatorios');
    const event = { id: crypto.randomUUID(), orgId, model, provider, taskType, success: Boolean(success), testsPassed: Number(testsPassed), testsTotal: Number(testsTotal), costUsd: Number(costUsd), latencyMs: Number(latencyMs), repairs: Number(repairs), regression: Boolean(regression), createdAt: this.now().toISOString() };
    this.events.push(event);
    return structuredClone(event);
  }
  rank({ orgId, taskType = null } = {}) {
    const grouped = new Map();
    for (const event of this.events.filter((item) => item.orgId === orgId && (!taskType || item.taskType === taskType))) {
      const key = `${event.provider}:${event.model}`;
      const item = grouped.get(key) ?? { provider: event.provider, model: event.model, runs: 0, successes: 0, regressions: 0, testsPassed: 0, testsTotal: 0, costUsd: 0, latencyMs: 0, repairs: 0 };
      item.runs++; item.successes += event.success ? 1 : 0; item.regressions += event.regression ? 1 : 0; item.testsPassed += event.testsPassed; item.testsTotal += event.testsTotal; item.costUsd += event.costUsd; item.latencyMs += event.latencyMs; item.repairs += event.repairs; grouped.set(key, item);
    }
    return [...grouped.values()].map((item) => ({ ...item, successRate: item.runs ? item.successes / item.runs : 0, testPassRate: item.testsTotal ? item.testsPassed / item.testsTotal : 0, averageCostUsd: item.runs ? item.costUsd / item.runs : 0, averageLatencyMs: item.runs ? item.latencyMs / item.runs : 0, score: Number(((item.successes / Math.max(1, item.runs)) * 50 + (item.testsPassed / Math.max(1, item.testsTotal)) * 30 - item.regressions * 10 - item.repairs * 2 - item.costUsd).toFixed(3)) })).sort((a, b) => b.score - a.score);
  }
}
