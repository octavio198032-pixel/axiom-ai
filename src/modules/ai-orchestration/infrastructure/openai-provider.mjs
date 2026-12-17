import { normalizeChatRequest } from '../domain/llm-provider.mjs';
import { HttpLLMProvider } from './http-llm-provider.mjs';

export class OpenAIProvider extends HttpLLMProvider {
  constructor(options = {}) {
    super({ id: 'openai', capabilities: ['code-analysis', 'generation', 'reasoning'], ...options, baseUrl: options.baseUrl ?? 'https://api.openai.com/v1', pricing: options.pricing ?? {} });
  }

  async generate(request = {}) {
    const normalized = normalizeChatRequest(request);
    const body = { model: this.model, messages: normalized.messages, max_tokens: normalized.maxTokens };
    if (normalized.temperature !== undefined) body.temperature = normalized.temperature;
    return this.requestJson(`${this.baseUrl}/chat/completions`, {
      method: 'POST', headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }, (payload) => ({ provider: this.id, model: payload.model ?? this.model, text: payload.choices?.[0]?.message?.content ?? '', usage: payload.usage ?? {} , raw: payload }));
  }
}
