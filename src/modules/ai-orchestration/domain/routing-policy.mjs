const LEVEL_REQUIREMENTS = {
  simple: { minQuality: 60, preferredLatency: 'fast' },
  medium: { minQuality: 75, preferredLatency: 'medium' },
  high: { minQuality: 85, preferredLatency: 'medium' },
  critical: { minQuality: 90, preferredLatency: 'medium' },
};

export function estimateModelCost(model, { inputTokens = 0, outputTokens = 0 } = {}) {
  return Number((((inputTokens / 1_000_000) * (model.inputUsdPerMillion ?? 0)) + ((outputTokens / 1_000_000) * (model.outputUsdPerMillion ?? 0))).toFixed(6));
}

export function scoreCandidate(candidate, request = {}) {
  const complexity = request.complexity?.level ?? request.complexity ?? 'medium';
  const requirement = LEVEL_REQUIREMENTS[complexity] ?? LEVEL_REQUIREMENTS.medium;
  const required = new Set(request.requiredCapabilities ?? []);
  const capabilities = new Set(candidate.capabilities ?? []);
  if (![...required].every((capability) => capabilities.has(capability))) return Number.NEGATIVE_INFINITY;
  if (candidate.health?.status === 'unhealthy' || candidate.health?.status === 'open') return Number.NEGATIVE_INFINITY;
  if (request.maxCostUsd != null && candidate.estimatedCostUsd > request.maxCostUsd) return Number.NEGATIVE_INFINITY;
  if (candidate.quality < requirement.minQuality) return Number.NEGATIVE_INFINITY;

  let score = candidate.quality;
  if (candidate.health?.status === 'healthy') score += 20;
  if (candidate.latencyMs != null) score += Math.max(0, 20 - candidate.latencyMs / 100);
  if (candidate.latencyClass === requirement.preferredLatency) score += 8;
  score -= Math.min(25, (candidate.estimatedCostUsd ?? 0) * 10);
  score += Math.min(10, candidate.priority ?? 0);
  if (request.preferredProviders?.includes(candidate.provider)) score += 12;
  return score;
}

export function selectCandidate(candidates, request = {}) {
  const ranked = candidates
    .map((candidate) => ({ candidate, score: scoreCandidate(candidate, request) }))
    .filter((entry) => Number.isFinite(entry.score))
    .sort((a, b) => b.score - a.score);
  if (ranked.length === 0) throw new Error('No hay un modelo compatible con las capacidades, política y presupuesto solicitados.');
  return { ...ranked[0], alternatives: ranked.slice(1).map((entry) => entry.candidate) };
}
