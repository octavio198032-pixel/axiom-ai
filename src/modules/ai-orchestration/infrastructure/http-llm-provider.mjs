import { LLMProvider, LLMProviderError, estimateTokens, normalizeChatRequest, withTimeout } from '../domain/llm-provider.mjs';
import { estimateModelCost } from '../domain/routing-policy.mjs';

export class HttpLLMProvider extends LLMProvider {
  constructor(options = {}) {
    super(options);
    this.apiKey = options.apiKey;
    this.baseUrl = options.baseUrl;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 30_000;
  }

  isConfigured() {
    return typeof this.apiKey === 'string' && this.apiKey.trim().length > 0;
  }

  metadata() {
    return {
      ...super.metadata(),
      configured: this.isConfigured(),
    };
  }

  estimateCost(request = {}) {
    const normalized = normalizeChatRequest(request);
    const inputTokens = normalized.messages.reduce((sum, message) => sum + estimateTokens(message.content), 0);
    return { inputTokens, outputTokens: normalized.maxTokens, estimatedCostUsd: estimateModelCost(this.pricing, { inputTokens, outputTokens: normalized.maxTokens }) };
  }

  async requestJson(url, init, parseResponse) {
    if (!this.isConfigured()) {
      throw new LLMProviderError('Proveedor no disponible.', {
        provider: this.id,
        statusCode: 503,
        retryable: true,
      });
    }
    try {
      const response = await withTimeout((signal) => this.fetchImpl(url, { ...init, signal }), this.timeoutMs);
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new LLMProviderError(payload?.error?.message ?? payload?.error?.status ?? `Proveedor ${this.id} respondió HTTP ${response.status}.`, {
          provider: this.id, statusCode: response.status >= 500 ? 502 : response.status, retryable: response.status === 408 || response.status === 429 || response.status >= 500,
        });
      }
      return parseResponse(payload);
    } catch (error) {
      if (error instanceof LLMProviderError) throw error;
      throw new LLMProviderError(`Error de red con ${this.id}.`, { provider: this.id, statusCode: 502, retryable: true, cause: error });
    }
  }
}
