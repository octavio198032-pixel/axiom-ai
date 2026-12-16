import { analyzeComplexity } from '../domain/complexity-analyzer.mjs';
import { findModel } from '../domain/model-catalog.mjs';
import { selectCandidate } from '../domain/routing-policy.mjs';

export class AIOrchestrator {
  constructor({ providers = [], catalog = [], healthByProvider = {} } = {}) {
    this.providers = providers;
    this.catalog = catalog;
    this.healthByProvider = healthByProvider;
  }

  toLLMRequest(request) {
    if (Array.isArray(request.messages) && request.messages.length > 0) return request;
    const files = (request.files ?? []).map((file) => `\n--- ${file.path} ---\n${file.content ?? ''}`).join('');
    return {
      ...request,
      messages: [{ role: 'user', content: `${request.prompt ?? 'Analiza el siguiente código.'}${files}` }],
    };
  }

  candidatesFor(request) {
    const complexity = request.complexity ?? analyzeComplexity(request.files ?? []);
    const llmRequest = this.toLLMRequest(request);
    return this.providers
      .filter((provider) => typeof provider.isConfigured !== 'function' || provider.isConfigured())
      .map((provider) => {
      const metadata = provider.metadata();
      const catalogModel = this.catalog.find((model) => model.provider === metadata.id && model.model === metadata.model)
        ?? findModel(metadata.id, metadata.model)
        ?? { provider: metadata.id, model: metadata.model, capabilities: metadata.capabilities, quality: 70, latencyClass: 'medium', inputUsdPerMillion: 0, outputUsdPerMillion: 0 };
      const estimate = provider.estimateCost(llmRequest);
        return {
        ...catalogModel,
        ...metadata,
        ...estimate,
        complexity,
        health: this.healthByProvider[metadata.id] ?? { status: 'healthy' },
        providerInstance: provider,
        };
      });
  }

  route(request = {}) {
    const complexity = request.complexity ?? analyzeComplexity(request.files ?? []);
    const selection = selectCandidate(this.candidatesFor({ ...request, complexity }), { ...request, complexity });
    const { candidate, alternatives, score } = selection;
    return {
      provider: candidate.provider,
      model: candidate.model,
      complexity,
      estimatedCostUsd: candidate.estimatedCostUsd,
      score,
      fallbackCandidates: alternatives.map((item) => ({ provider: item.provider, model: item.model })),
    };
  }

  async execute(request = {}) {
    const complexity = request.complexity ?? analyzeComplexity(request.files ?? []);
    const { candidate, alternatives } = selectCandidate(this.candidatesFor({ ...request, complexity }), { ...request, complexity });
    const llmRequest = this.toLLMRequest(request);
    const ordered = [candidate, ...alternatives];
    let lastError;
    for (let index = 0; index < ordered.length; index += 1) {
      const selected = ordered[index];
      try {
        const result = await selected.providerInstance.generate(llmRequest);
        return {
          ...result,
          operationId: request.operationId,
          usage: { ...result.usage, estimatedCostUsd: selected.estimatedCostUsd },
          routing: {
            selectionMode: 'automatic', complexity, fallbackUsed: index > 0,
            originalProvider: candidate.provider, selectedProvider: selected.provider,
          },
        };
      } catch (error) {
        lastError = error;
        if (!error.retryable || index === ordered.length - 1) throw error;
      }
    }
    throw lastError;
  }
}
