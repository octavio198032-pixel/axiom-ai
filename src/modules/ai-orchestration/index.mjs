import { AIOrchestrator } from './application/ai-orchestrator.mjs';
import { MODEL_CATALOG } from './domain/model-catalog.mjs';
import { AnthropicProvider } from './infrastructure/anthropic-provider.mjs';
import { GoogleProvider } from './infrastructure/google-provider.mjs';
import { OpenAIProvider } from './infrastructure/openai-provider.mjs';
import { EnvironmentSecretProvider } from './ports/secret-provider.mjs';

export { AIOrchestrator } from './application/ai-orchestrator.mjs';
export { AIAdministrator } from './application/ai-administrator.mjs';
export { CapabilityDiscoveryManager, createCapabilityManifestId } from './application/capability-discovery.mjs';
export { analyzeComplexity } from './domain/complexity-analyzer.mjs';
export { MODEL_CATALOG, findModel } from './domain/model-catalog.mjs';
export { LLMProvider, LLMProviderError } from './domain/llm-provider.mjs';
export { estimateModelCost, scoreCandidate, selectCandidate } from './domain/routing-policy.mjs';
export { INITIAL_GATEWAY_ROLE_PROFILE, getInitialGatewayRoleProfile } from './domain/gateway-role-profiles.mjs';
export { AnthropicProvider } from './infrastructure/anthropic-provider.mjs';
export { GoogleProvider } from './infrastructure/google-provider.mjs';
export { OpenAIProvider } from './infrastructure/openai-provider.mjs';

export function createConfiguredProviders({ env = process.env, catalog = MODEL_CATALOG } = {}) {
  const secrets = new EnvironmentSecretProvider(env);
  const modelFor = (provider) => catalog.find((model) => model.provider === provider);
  const openai = modelFor('openai');
  const anthropic = modelFor('anthropic');
  const google = modelFor('google');
  return [
    new OpenAIProvider({ model: openai.model, pricing: openai, apiKey: secrets.get('openai'), baseUrl: env.OPENAI_BASE_URL }),
    new AnthropicProvider({ model: anthropic.model, pricing: anthropic, apiKey: secrets.get('anthropic'), baseUrl: env.ANTHROPIC_BASE_URL }),
    new GoogleProvider({ model: google.model, pricing: google, apiKey: secrets.get('google'), baseUrl: env.GOOGLE_BASE_URL }),
  ];
}

export function createAIOrchestrator(options = {}) {
  const catalog = options.catalog ?? MODEL_CATALOG;
  const providers = options.providers ?? createConfiguredProviders({ env: options.env, catalog });
  return new AIOrchestrator({ ...options, providers, catalog });
}
