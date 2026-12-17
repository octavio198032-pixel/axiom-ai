/** Provider-neutral routing. Secrets are never returned by status(). */
const riskLevelIsCritical = (risk) => risk === 'high' || risk === 'critical';
export class ModelRouter {
  constructor({ env = process.env } = {}) { this.env = env; }
  route(taskType = 'general', { complexity = 'medium', risk = 'low', requiresVision = false } = {}) {
    const map = { planner: 'PLANNER', architect: 'PLANNER', coder: 'CODER', frontend: 'CODER', backend: 'CODER', reviewer: 'REVIEWER', security: 'REVIEWER', general: 'GENERAL', vision: 'VISION' };
    const suffix = map[taskType] ?? 'GENERAL';
    const riskLevel = ['low', 'medium', 'high', 'critical'].includes(risk) ? risk : 'high';
    const complexityLevel = ['low', 'medium', 'high', 'critical'].includes(complexity) ? complexity : 'high';
    const critical = riskLevelIsCritical(riskLevel);
    const tier = critical || complexityLevel === 'critical' || complexityLevel === 'high' ? 'PREMIUM' : complexityLevel === 'low' ? 'ECONOMY' : 'STANDARD';
    const model = (critical || complexityLevel === 'critical' || complexityLevel === 'high' ? this.env.AXIOM_MODEL_PREMIUM : null) || this.env[`AXIOM_MODEL_${suffix}`] || this.env[`AXIOM_MODEL_${tier}`] || this.env.AXIOM_LLM_MODEL || null;
    return { provider: this.env.AXIOM_LLM_PROVIDER || 'openai-compatible', model, configured: Boolean(model && this.env.AXIOM_LLM_API_KEY && this.env.AXIOM_LLM_BASE_URL), taskType, complexity: complexityLevel, risk: riskLevel, requiresVision: Boolean(requiresVision), qualityTier: tier, selectionPolicy: 'risk-complexity-role-config', fallbackAvailable: Boolean(this.env.AXIOM_LLM_MODEL) };
  }
  status() { return { provider: this.env.AXIOM_LLM_PROVIDER || 'openai-compatible', configured: Boolean(this.env.AXIOM_LLM_API_KEY && this.env.AXIOM_LLM_BASE_URL && this.env.AXIOM_LLM_MODEL), routes: Object.fromEntries(['planner', 'coder', 'reviewer', 'vision'].map((key) => [key, this.route(key)])), secretsExposed: false }; }
}

export class OpenAICompatibleProvider {
  constructor({baseUrl,apiKey,fetchImpl=fetch,timeoutMs=45000}={}) { this.baseUrl=baseUrl?.replace(/\/$/,'');this.apiKey=apiKey;this.fetchImpl=fetchImpl;this.timeoutMs=timeoutMs; }
  async generate({model,messages,temperature=0.2,maxTokens=3000}) {
    if(!this.baseUrl||!this.apiKey||!model) throw new Error('Proveedor LLM no configurado');
    const controller=new AbortController(); const timer=setTimeout(()=>controller.abort(),this.timeoutMs);
    try {
      const response=await this.fetchImpl(`${this.baseUrl}/chat/completions`,{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${this.apiKey}`},body:JSON.stringify({model,messages,temperature,max_tokens:maxTokens}),signal:controller.signal});
      if(!response.ok) throw new Error(`Proveedor LLM respondió HTTP ${response.status}`);
      const data=await response.json(); const content=data?.choices?.[0]?.message?.content;
      if(typeof content!=='string'||!content.trim()) throw new Error('Respuesta LLM vacía o inválida');
      return {content,usage:data.usage??null,model:data.model??model};
    } finally { clearTimeout(timer); }
  }
}
