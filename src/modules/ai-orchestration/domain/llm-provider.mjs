export class LLMProviderError extends Error {
  constructor(message, { provider, statusCode = 502, retryable = false, cause } = {}) {
    super(message, { cause });
    this.name = 'LLMProviderError';
    this.provider = provider;
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}

export class LLMProvider {
  constructor({ id, model, capabilities = [], pricing = {} } = {}) {
    if (!id || !model) throw new Error('LLMProvider requiere id y model.');
    this.id = id;
    this.model = model;
    this.capabilities = new Set(capabilities);
    this.pricing = pricing;
  }

  metadata() {
    return { id: this.id, model: this.model, capabilities: [...this.capabilities], pricing: this.pricing };
  }

  async healthCheck() {
    return { status: 'unknown', provider: this.id };
  }

  async estimateCost() {
    throw new Error('estimateCost no implementado.');
  }

  async generate() {
    throw new Error('generate no implementado.');
  }
}

export function withTimeout(promiseFactory, timeoutMs, message = 'LLM request timed out') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(message), timeoutMs);
  return Promise.resolve()
    .then(() => promiseFactory(controller.signal))
    .finally(() => clearTimeout(timer));
}

export function normalizeChatRequest(request = {}) {
  if (!Array.isArray(request.messages) || request.messages.length === 0) {
    throw new LLMProviderError('Se requiere al menos un mensaje.', { statusCode: 422 });
  }
  return {
    messages: request.messages.map((message) => ({
      role: message.role === 'assistant' ? 'assistant' : message.role === 'system' ? 'system' : 'user',
      content: String(message.content ?? ''),
    })),
    maxTokens: Number.isInteger(request.maxTokens) ? request.maxTokens : 1024,
    temperature: typeof request.temperature === 'number' ? request.temperature : undefined,
    metadata: request.metadata ?? {},
  };
}

export function estimateTokens(text = '') {
  return Math.max(1, Math.ceil(String(text).length / 4));
}
