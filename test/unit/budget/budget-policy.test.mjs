import test from 'node:test';
import assert from 'node:assert/strict';
import { assertBudgetPolicy, BudgetDeniedError, BudgetValidationError, evaluateBudgetPolicy, normalizeBudgetPolicy, validateTtl } from '../../../src/modules/budget/index.mjs';

const policy = {
  dailyBudgetUsd: '100',
  monthlyBudgetUsd: '1000',
  maxOperationCostUsd: '25',
  requireApprovalAboveUsd: '10',
  allowedProviders: ['openai', 'anthropic'],
  blockedModels: ['unsafe-model'],
};

test('permite una operación que cumple la política y aplica TTL por defecto', () => {
  const result = evaluateBudgetPolicy({ policy, amountUsd: '9.50', provider: 'openai', model: 'safe-model' });
  assert.deepEqual(result, { allowed: true, amountUsd: '9.5', ttlSeconds: 900 });
});

test('rechaza por máximo de operación, proveedor, modelo y aprobación', () => {
  assert.equal(evaluateBudgetPolicy({ policy, amountUsd: '25.01', provider: 'openai', model: 'safe-model' }).reason, 'operation_limit');
  assert.equal(evaluateBudgetPolicy({ policy, amountUsd: '1', provider: 'other', model: 'safe-model' }).reason, 'provider_not_allowed');
  assert.equal(evaluateBudgetPolicy({ policy, amountUsd: '1', provider: 'openai', model: 'unsafe-model' }).reason, 'model_blocked');
  assert.equal(evaluateBudgetPolicy({ policy, amountUsd: '10.01', provider: 'openai', model: 'safe-model' }).reason, 'approval_required');
  assert.equal(evaluateBudgetPolicy({ policy, amountUsd: '10.01', provider: 'openai', model: 'safe-model', approved: true }).allowed, true);
});

test('assertBudgetPolicy expone error 402 con código estable', () => {
  assert.throws(
    () => assertBudgetPolicy({ policy, amountUsd: '26', provider: 'openai', model: 'safe-model' }),
    error => error instanceof BudgetDeniedError && error.statusCode === 402 && error.reason === 'operation_limit',
  );
});

test('valida y limita TTL', () => {
  assert.equal(validateTtl(undefined), 900);
  assert.equal(validateTtl(3600), 3600);
  for (const ttl of [0, 3601, 1.5, '900']) assert.throws(() => validateTtl(ttl), BudgetValidationError);
  assert.throws(() => normalizeBudgetPolicy({ defaultTtlSeconds: 0 }), BudgetValidationError);
});
