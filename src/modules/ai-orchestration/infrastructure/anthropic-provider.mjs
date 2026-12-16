import { normalizeChatRequest } from '../domain/llm-provider.mjs';
import { HttpLLMProvider } from './http-llm-provider.mjs';

export class AnthropicProvider extends HttpLLMProvider {
  constructor(options = {}) {
    super({ id: 'anthropic', capabilities: ['code-analysis', 'generation', 'reasoning'], ...options, baseUrl: options.baseUrl ?? 'https://api.anthropic.com/v1', pricing: options.pricing ?? {} });
    this.anthropicVersion = options.anthropicVersion ?? '2023-06-01';
  }

  async generate(request = {}) {
    const normalized = normalizeChatRequest(request);
    const system = normalized.messages.filter((message) => message.role === 'system').map((message) => message.content).join('\n') || undefined;
    const messages = normalized.messages.filter((message) => message.role !== 'system').map((message) => ({ role: message.role, content: message.content }));
    const body = { model: this.model, max_tokens: normalized.maxTokens, messages };
    if (system) body.system = system;
    if (normalized.temperature !== undefined) body.temperature = normalized.temperature;
    return this.requestJson(`${this.baseUrl}/messages`, {
      method: 'POST', headers: { 'x-api-key': this.apiKey, 'anthropic-version': this.anthropicVersion, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }, (payload) => ({ provider: this.id, model: payload.model ?? this.model, text: (payload.content ?? []).filter((part) => part.type === 'text').map((part) => part.text).join(''), usage: payload.usage ?? {}, raw: payload }));
  }
}
