import { findModel } from './model-catalog.mjs';

export const INITIAL_GATEWAY_ROLE_PROFILE = Object.freeze([
  { role: 'primary_brain', label: 'Cerebro principal', requested: 'GPT-6 Astra', provider: 'openai', model: 'gpt-4.1', status: 'active', capabilities: ['reasoning', 'generation'], reason: 'Fallback estable hasta que el modelo solicitado esté disponible en el catálogo.' },
  { role: 'primary_coder', label: 'Programador principal', requested: 'Claude Sonnet', provider: 'anthropic', model: 'claude-3-7-sonnet-latest', status: 'active', capabilities: ['code-analysis', 'generation', 'reasoning'] },
  { role: 'architecture_specialist', label: 'Especialista de arquitectura', requested: 'Claude Opus', provider: 'anthropic', model: 'claude-3-7-sonnet-latest', status: 'fallback', capabilities: ['code-analysis', 'reasoning'], reason: 'Usa Sonnet hasta registrar un modelo Opus compatible y aprobado.' },
  { role: 'second_reasoner', label: 'Segundo razonador', requested: 'Gemini', provider: 'google', model: 'gemini-2.5-pro', status: 'active', capabilities: ['reasoning', 'code-analysis'] },
  { role: 'visual_analyzer', label: 'Analizador visual', requested: 'Gemini', provider: 'google', model: 'gemini-2.5-pro', status: 'planned', capabilities: ['vision'], reason: 'Requiere habilitar entrada multimodal y pruebas contractuales.' },
  { role: 'web_research', label: 'Investigación web', requested: 'Perplexity', provider: 'perplexity', model: null, status: 'planned', capabilities: ['web-search'], reason: 'Pendiente de conector, secretos y políticas de privacidad.' },
  { role: 'web_extraction', label: 'Extracción web', requested: 'Firecrawl', provider: 'firecrawl', model: null, status: 'planned', capabilities: ['web-extraction'], reason: 'Pendiente de conector, límites de dominio y sanitización.' },
  { role: 'image_generation', label: 'Generación de imágenes', requested: 'GPT Image', provider: 'openai', model: null, status: 'planned', capabilities: ['image-generation'], reason: 'Pendiente de adaptador de imágenes y presupuesto separado.' },
  { role: 'routing', label: 'Enrutamiento', requested: 'OpenRouter + adaptadores propios', provider: 'openrouter', model: null, status: 'planned', capabilities: ['routing'], reason: 'El router interno de AXIOM permanece como autoridad hasta validar el conector.' },
]);

export function getInitialGatewayRoleProfile({ catalog = [] } = {}) {
  return INITIAL_GATEWAY_ROLE_PROFILE.map((entry) => {
    const configured = entry.model ? (catalog.find((candidate) => candidate.provider === entry.provider && candidate.model === entry.model) ?? findModel(entry.provider, entry.model)) : null;
    return {
      ...entry,
      configured: Boolean(configured),
      configuredModel: configured?.model ?? null,
      available: entry.status === 'active' && Boolean(configured),
    };
  });
}
