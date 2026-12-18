import { compareMoney, normalizeMoney } from './money.mjs';
import { BudgetDeniedError, BudgetValidationError } from './budget-errors.mjs';

const DEFAULT_TTL_SECONDS = 15 * 60;
const MIN_TTL_SECONDS = 1;
const MAX_TTL_SECONDS = 60 * 60;

function list(value) {
  return Array.isArray(value) ? value.map(String).filter(Boolean) : [];
}

export function normalizeBudgetPolicy(input = {}) {
  const policy = {
    dailyBudgetUsd: input.dailyBudgetUsd == null ? null : normalizeMoney(String(input.dailyBudgetUsd)),
    monthlyBudgetUsd: input.monthlyBudgetUsd == null ? null : normalizeMoney(String(input.monthlyBudgetUsd)),
    maxOperationCostUsd: input.maxOperationCostUsd == null ? null : normalizeMoney(String(input.maxOperationCostUsd)),
    requireApprovalAboveUsd: input.requireApprovalAboveUsd == null ? null : normalizeMoney(String(input.requireApprovalAboveUsd)),
    allowedProviders: list(input.allowedProviders),
    blockedModels: list(input.blockedModels),
    defaultTtlSeconds: input.defaultTtlSeconds ?? DEFAULT_TTL_SECONDS,
  };
  if (!Number.isInteger(policy.defaultTtlSeconds) || policy.defaultTtlSeconds < MIN_TTL_SECONDS || policy.defaultTtlSeconds > MAX_TTL_SECONDS) {
    throw new BudgetValidationError(`El TTL debe estar entre ${MIN_TTL_SECONDS} y ${MAX_TTL_SECONDS} segundos.`);
  }
  return Object.freeze(policy);
}

export function validateTtl(ttlSeconds, defaultTtlSeconds = DEFAULT_TTL_SECONDS) {
  const ttl = ttlSeconds ?? defaultTtlSeconds;
  if (!Number.isInteger(ttl) || ttl < MIN_TTL_SECONDS || ttl > MAX_TTL_SECONDS) {
    throw new BudgetValidationError(`El TTL debe estar entre ${MIN_TTL_SECONDS} y ${MAX_TTL_SECONDS} segundos.`);
  }
  return ttl;
}

export function evaluateBudgetPolicy({ policy: rawPolicy, amountUsd, provider, model, approved = false, ttlSeconds } = {}) {
  const policy = normalizeBudgetPolicy(rawPolicy);
  const amount = normalizeMoney(String(amountUsd), { allowZero: false });
  const ttl = validateTtl(ttlSeconds, policy.defaultTtlSeconds);

  if (policy.maxOperationCostUsd && compareMoney(amount, policy.maxOperationCostUsd) > 0) {
    return { allowed: false, reason: 'operation_limit', amountUsd: amount, ttlSeconds: ttl };
  }
  if (policy.allowedProviders.length > 0 && !policy.allowedProviders.includes(provider)) {
    return { allowed: false, reason: 'provider_not_allowed', amountUsd: amount, ttlSeconds: ttl };
  }
  if (policy.blockedModels.includes(model)) {
    return { allowed: false, reason: 'model_blocked', amountUsd: amount, ttlSeconds: ttl };
  }
  if (policy.requireApprovalAboveUsd && compareMoney(amount, policy.requireApprovalAboveUsd) > 0 && !approved) {
    return { allowed: false, reason: 'approval_required', amountUsd: amount, ttlSeconds: ttl };
  }
  return { allowed: true, amountUsd: amount, ttlSeconds: ttl };
}

export function assertBudgetPolicy(input) {
  const result = evaluateBudgetPolicy(input);
  if (!result.allowed) throw new BudgetDeniedError(result.reason, result);
  return result;
}

export const BUDGET_TTL_SECONDS = Object.freeze({ DEFAULT: DEFAULT_TTL_SECONDS, MIN: MIN_TTL_SECONDS, MAX: MAX_TTL_SECONDS });
