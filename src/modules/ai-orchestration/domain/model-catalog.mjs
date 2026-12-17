export const MODEL_CATALOG = Object.freeze([
  {
    provider: 'openai', model: 'gpt-4.1-mini', capabilities: ['code-analysis', 'generation', 'reasoning'],
    contextWindow: 1_000_000, quality: 78, latencyClass: 'fast', inputUsdPerMillion: 0.40, outputUsdPerMillion: 1.60,
  },
  {
    provider: 'openai', model: 'gpt-4.1', capabilities: ['code-analysis', 'generation', 'reasoning'],
    contextWindow: 1_000_000, quality: 91, latencyClass: 'medium', inputUsdPerMillion: 2.00, outputUsdPerMillion: 8.00,
  },
  {
    provider: 'anthropic', model: 'claude-3-7-sonnet-latest', capabilities: ['code-analysis', 'generation', 'reasoning'],
    contextWindow: 200_000, quality: 93, latencyClass: 'medium', inputUsdPerMillion: 3.00, outputUsdPerMillion: 15.00,
  },
  {
    provider: 'google', model: 'gemini-2.5-flash', capabilities: ['code-analysis', 'generation'],
    contextWindow: 1_000_000, quality: 82, latencyClass: 'fast', inputUsdPerMillion: 0.30, outputUsdPerMillion: 2.50,
  },
  {
    provider: 'google', model: 'gemini-2.5-pro', capabilities: ['code-analysis', 'generation', 'reasoning'],
    contextWindow: 1_000_000, quality: 92, latencyClass: 'medium', inputUsdPerMillion: 1.25, outputUsdPerMillion: 10.00,
  },
]);

export function findModel(provider, model) {
  return MODEL_CATALOG.find((candidate) => candidate.provider === provider && candidate.model === model) ?? null;
}
