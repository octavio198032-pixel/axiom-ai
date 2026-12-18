import test from 'node:test';
import assert from 'node:assert/strict';
import { addMoney, compareMoney, isPositiveMoney, normalizeMoney, subtractMoney } from '../../../src/modules/budget/index.mjs';

test('normaliza montos con precisión decimal fija sin usar floats', () => {
  assert.equal(normalizeMoney('001.230000'), '1.23');
  assert.equal(addMoney('0.000001', '0.000002'), '0.000003');
  assert.equal(subtractMoney('10.5', '0.5'), '10');
  assert.equal(compareMoney('1.000001', '1.000000'), 1);
});

test('rechaza montos inválidos, negativos, con exceso de escala y cero cuando se exige positivo', () => {
  for (const value of ['-1', '1.0000001', '1,2', '']) {
    assert.throws(() => normalizeMoney(value), /Monto decimal inválido|no puede ser negativo/);
  }
  assert.throws(() => normalizeMoney('0', { allowZero: false }), /positivo/);
  assert.equal(isPositiveMoney('0'), false);
  assert.equal(isPositiveMoney('0.01'), true);
  assert.throws(() => subtractMoney('1', '2'), /negativo/);
});

test('rechaza tipos no string en la frontera financiera', () => {
  assert.throws(() => normalizeMoney(1.25), /string decimal/);
});
