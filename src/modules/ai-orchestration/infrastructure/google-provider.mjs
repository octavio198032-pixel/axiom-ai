import { normalizeChatRequest } from '../domain/llm-provider.mjs';
import { HttpLLMProvider } from './http-llm-provider.mjs';

export class GoogleProvider extends HttpLLMProvider {
  constructor(options = {}) {
    super({ id: 'google', capabilities: ['code-analysis', 'generation'], ...options, baseUrl: options.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta', pricing: options.pricing ?? {} });
  }

  async generate(request = {}) {
    const normalized = normalizeChatRequest(request);
    const system = normalized.messages.filter((message) => message.role === 'system').map((message) => ({ text: message.content }));
    const contents = normalized.messages.filter((message) => message.role !== 'system').map((message) => ({ role: message.role === 'assistant' ? 'model' : 'user', parts: [{ text: message.content }] }));
    const body = { contents, generationConfig: { maxOutputTokens: normalized.maxTokens } };
    if (system.length > 0) body.systemInstruction = { parts: system };
    if (normalized.temperature !== undefined) body.generationConfig.temperature = normalized.temperature;
    const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey ?? '')}`;
    return this.requestJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, (payload) => ({ provider: this.id, model: this.model, text: payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '', usage: payload.usageMetadata ?? {}, raw: payload }));
  }
}
