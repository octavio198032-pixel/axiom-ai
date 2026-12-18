export class BudgetError extends Error {
  constructor(message, { code = 'BUDGET_ERROR', statusCode = 422, details = undefined, cause = undefined } = {}) {
    super(message, { cause });
    this.name = 'BudgetError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class BudgetValidationError extends BudgetError {
  constructor(message, details = undefined) {
    super(message, { code: 'BUDGET_VALIDATION_ERROR', statusCode: 422, details });
    this.name = 'BudgetValidationError';
  }
}

export class BudgetDeniedError extends BudgetError {
  constructor(reason, details = undefined) {
    const messages = {
      daily_limit: 'El límite diario de presupuesto fue excedido.',
      monthly_limit: 'El límite mensual de presupuesto fue excedido.',
      operation_limit: 'El costo máximo por operación fue excedido.',
      provider_not_allowed: 'El proveedor no está permitido por la política.',
      model_blocked: 'El modelo está bloqueado por la política.',
      approval_required: 'La operación requiere aprobación antes de ejecutarse.',
    };
    super(messages[reason] ?? 'La operación fue rechazada por la política de presupuesto.', {
      code: `BUDGET_${String(reason).toUpperCase()}`,
      statusCode: 402,
      details: { reason, ...details },
    });
    this.name = 'BudgetDeniedError';
    this.reason = reason;
  }
}

export class BudgetConflictError extends BudgetError {
  constructor(message, details = undefined) {
    super(message, { code: 'BUDGET_CONFLICT', statusCode: 409, details });
    this.name = 'BudgetConflictError';
  }
}
