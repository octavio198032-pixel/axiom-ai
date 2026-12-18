/** OpenAI-compatible gateway. Secrets remain server-side; outputs are always untrusted. */
export class LLMGateway {
  constructor({ env = process.env, fetchImpl = fetch } = {}) { this.env = env; this.fetchImpl = fetchImpl; }
  async complete({ route, messages, maxTokens = 5000, temperature = 0.15 }) {
    if (!route?.configured || !route.model || !this.env.AXIOM_LLM_API_KEY || !this.env.AXIOM_LLM_BASE_URL) {
      const error = new Error('Proveedor LLM no configurado para esta ruta'); error.statusCode = 503; throw error;
    }
    const base = String(this.env.AXIOM_LLM_BASE_URL).replace(/\/$/, '');
    // Generaciones de código completas pueden superar un minuto; configurable con AXIOM_LLM_TIMEOUT_MS (60 s a 10 min).
    const configured = Number(this.env.AXIOM_LLM_TIMEOUT_MS); const timeoutMs = Number.isFinite(configured) && configured > 0 ? Math.min(Math.max(configured, 60000), 600000) : 120000;
    const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await this.fetchImpl(`${base}/chat/completions`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${this.env.AXIOM_LLM_API_KEY}` },
        body: JSON.stringify({ model: route.model, messages, temperature, max_tokens: maxTokens }), signal: controller.signal,
      });
      if (!response.ok) { const e = new Error(`Proveedor LLM HTTP ${response.status}`); e.statusCode = response.status === 429 ? 429 : 502; throw e; }
      const payload = await response.json(); const content = payload?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) throw new Error('El proveedor devolvió una respuesta vacía');
      return { content, model: payload.model || route.model, usage: payload.usage || null, finishReason: payload?.choices?.[0]?.finish_reason ?? null };
    } catch (error) {
      if (error?.name === 'AbortError') throw Object.assign(new Error(`El proveedor LLM no respondió en ${Math.round(timeoutMs / 1000)} s`), { statusCode: 504 });
      throw error;
    } finally { clearTimeout(timeout); }
  }
}
