/** Provider-neutral model routing. Secrets are never returned by status(). */
export class ModelRouter {
  constructor({env=process.env}={}) { this.env=env; }
  route(taskType='general') {
    const modelMap={planner:'AXIOM_MODEL_PLANNER',coder:'AXIOM_MODEL_CODER',reviewer:'AXIOM_MODEL_REVIEWER',general:'AXIOM_LLM_MODEL'};
    const model=this.env[modelMap[taskType]||modelMap.general]||this.env.AXIOM_LLM_MODEL||null;
    return {provider:this.env.AXIOM_LLM_PROVIDER||'openai-compatible',model,configured:!!(model&&this.env.AXIOM_LLM_API_KEY&&this.env.AXIOM_LLM_BASE_URL)};
  }
  status() { return {provider:this.env.AXIOM_LLM_PROVIDER||'openai-compatible',configured:!!(this.env.AXIOM_LLM_API_KEY&&this.env.AXIOM_LLM_BASE_URL&&this.env.AXIOM_LLM_MODEL),routes:Object.fromEntries(['planner','coder','reviewer'].map(k=>[k,this.route(k)]))}; }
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
