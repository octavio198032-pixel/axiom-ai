import { findModel } from '../domain/model-catalog.mjs';
import { selectCandidate } from '../domain/routing-policy.mjs';

export class AIAdministrator {
  constructor({ providers = [], catalog = [], clock = () => Date.now() } = {}) {
    this.providers = providers;
    this.catalog = catalog;
    this.clock = clock;
    this.health = new Map();
    this.metrics = new Map();
  }

  providerEntry(provider) {
    const metadata = provider.metadata();
    const model = this.catalog.find((candidate) => candidate.provider === metadata.id && candidate.model === metadata.model)
      ?? findModel(metadata.id, metadata.model)
      ?? { provider: metadata.id, model: metadata.model, capabilities: metadata.capabilities, quality: 70, latencyClass: 'medium', inputUsdPerMillion: 0, outputUsdPerMillion: 0 };
    const health = this.health.get(metadata.id) ?? { status: 'unknown', checkedAt: null };
    const metrics = this.metrics.get(`${metadata.id}:${metadata.model}`) ?? this.emptyMetrics();
    return {
      provider: metadata.id,
      model: metadata.model,
      capabilities: metadata.capabilities,
      quality: model.quality,
      latencyClass: model.latencyClass,
      health: {
        status: health.status,
        checkedAt: health.checkedAt,
      },
      metrics,
      configured: typeof provider.isConfigured === 'function'
        ? provider.isConfigured()
        : Boolean(metadata.configured),
    };
  }

  emptyMetrics() {
    return { requests: 0, successes: 0, failures: 0, totalLatencyMs: 0, totalCostUsd: 0, averageLatencyMs: 0, averageCostUsd: 0, successRate: null, lastUsedAt: null };
  }

  async inspect({ probe = false } = {}) {
    const models = [];
    for (const provider of this.providers) {
      const metadata = provider.metadata();
      if (probe) {
        try {
          const result = await provider.healthCheck();
          this.health.set(metadata.id, { ...result, checkedAt: new Date(this.clock()).toISOString() });
        } catch (error) {
          this.health.set(metadata.id, { status: 'unhealthy', error: error.message, checkedAt: new Date(this.clock()).toISOString() });
        }
      }
      models.push(this.providerEntry(provider));
    }
    return { checkedAt: new Date(this.clock()).toISOString(), providers: models };
  }

  recordOutcome({ provider, model, success, latencyMs = 0, costUsd = 0 } = {}) {
    if (!provider || !model) return;
    const key = `${provider}:${model}`;
    const previous = this.metrics.get(key) ?? this.emptyMetrics();
    const requests = previous.requests + 1;
    const successes = previous.successes + (success ? 1 : 0);
    const failures = previous.failures + (success ? 0 : 1);
    this.metrics.set(key, {
      ...previous, requests, successes, failures,
      totalLatencyMs: previous.totalLatencyMs + Number(latencyMs),
      totalCostUsd: previous.totalCostUsd + Number(costUsd),
      averageLatencyMs: Number(((previous.totalLatencyMs + Number(latencyMs)) / requests).toFixed(2)),
      averageCostUsd: Number(((previous.totalCostUsd + Number(costUsd)) / requests).toFixed(6)),
      successRate: Number((successes / requests).toFixed(4)),
      lastUsedAt: new Date(this.clock()).toISOString(),
    });
  }

  async recommend(request = {}) {
    const candidates = [];
    for (const provider of this.providers) {
      const entry = this.providerEntry(provider);
      const estimate = await provider.estimateCost(request);
      candidates.push({ ...entry, ...estimate, latencyMs: entry.metrics.averageLatencyMs || undefined, priority: entry.metrics.successRate == null ? 0 : entry.metrics.successRate * 10 });
    }
    const selection = selectCandidate(candidates, request);
    return {
      selected: { provider: selection.candidate.provider, model: selection.candidate.model, score: selection.score },
      alternatives: selection.alternatives.map((candidate) => ({ provider: candidate.provider, model: candidate.model, score: candidate.score })),
      evaluatedAt: new Date(this.clock()).toISOString(),
    };
  }

  healthByProvider() {
    return Object.fromEntries(this.health.entries());
  }
}
