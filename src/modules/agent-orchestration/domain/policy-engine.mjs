const RISK_ORDER = Object.freeze({ low: 0, medium: 1, high: 2, critical: 3 });

export const DEFAULT_PROTECTED_ACTIONS = Object.freeze(new Set([
  'database.migrate',
  'auth.modify',
  'authorization.modify',
  'dependency.install',
  'staging.deploy',
  'production.deploy',
  'secret.read',
]));

export class PolicyEngine {
  constructor({ protectedActions = DEFAULT_PROTECTED_ACTIONS, maxAutomaticRisk = 'medium' } = {}) {
    this.protectedActions = new Set(protectedActions);
    this.maxAutomaticRisk = maxAutomaticRisk;
  }

  evaluate({ action = 'task.execute', riskLevel = 'low', mode = 'automatic', approved = false } = {}) {
    if (!(riskLevel in RISK_ORDER)) return { allowed: false, reason: `Nivel de riesgo inválido: ${riskLevel}.` };
    if (mode === 'manual' && !approved) return { allowed: false, reason: 'El modo manual requiere aprobación explícita.' };
    if (this.protectedActions.has(action) && !approved) {
      return { allowed: false, reason: `La acción protegida ${action} requiere aprobación.` };
    }
    if (mode === 'automatic' && RISK_ORDER[riskLevel] > RISK_ORDER[this.maxAutomaticRisk]) {
      return { allowed: false, reason: `El riesgo ${riskLevel} supera el máximo automático ${this.maxAutomaticRisk}.` };
    }
    return { allowed: true, reason: 'Acción permitida por la política vigente.' };
  }

  assertAllowed(input) {
    const decision = this.evaluate(input);
    if (!decision.allowed) {
      const error = new Error(`Política denegó la acción: ${decision.reason}`);
      error.code = 'POLICY_DENIED';
      error.decision = decision;
      throw error;
    }
    return decision;
  }
}
