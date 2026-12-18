import test from 'node:test';
import assert from 'node:assert/strict';
import { allowedReservationTransitions, assertReservationTransition, canTransitionReservation, isTerminalReservationState, RESERVATION_STATES } from '../../../src/modules/budget/index.mjs';

test('define las tres transiciones válidas desde reserved', () => {
  assert.deepEqual(allowedReservationTransitions(RESERVATION_STATES.RESERVED), ['consumed', 'released', 'expired']);
  assert.equal(canTransitionReservation('reserved', 'consumed'), true);
  assert.equal(canTransitionReservation('reserved', 'released'), true);
  assert.equal(canTransitionReservation('reserved', 'expired'), true);
});

test('los estados terminales no pueden mutar y una transición inválida es conflicto', () => {
  for (const state of ['consumed', 'released', 'expired']) {
    assert.equal(isTerminalReservationState(state), true);
    assert.equal(canTransitionReservation(state, 'reserved'), false);
  }
  assert.throws(() => assertReservationTransition('consumed', 'released'), error => error.code === 'BUDGET_CONFLICT' && error.statusCode === 409);
});
