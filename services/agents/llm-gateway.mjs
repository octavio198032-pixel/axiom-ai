/** OpenAI-compatible gateway. Secrets remain server-side; outputs are always untrusted. */
export class LLMGateway {
  constructor({ env = process.env, fetchImpl = fetch } = {}) { this.env = env; this.fetchImpl = fetchImpl; }
  async complete({ route, messages, maxTokens = 5000, temperature = 0.15 }) {
    if (!route?.configured || !route.model || !this.env.AXIOM_LLM_API_KEY || !this.env.AXIOM_LLM_BASE_URL) {
      const error = new Error('Proveedor LLM no configurado para esta ruta'); error.statusCode = 503; throw error;
    }
    const base = String(this.env.AXIOM_LLM_BASE_URL).replace(/\/$/, '');
    const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 60000);
    try {
      const response = await this.fetchImpl(`${base}/chat/completions`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${this.env.AXIOM_LLM_API_KEY}` },
        body: JSON.stringify({ model: route.model, messages, temperature, max_tokens: maxTokens }), signal: controller.signal,
      });
      if (!response.ok) { const e = new Error(`Proveedor LLM HTTP ${response.status}`); e.statusCode = response.status === 429 ? 429 : 502; throw e; }
      const payload = await response.json(); const content = payload?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) throw new Error('El proveedor devolvió una respuesta vacía');
      return { content, model: payload.model || route.model, usage: payload.usage || null };
    } finally { clearTimeout(timeout); }
  }
}
