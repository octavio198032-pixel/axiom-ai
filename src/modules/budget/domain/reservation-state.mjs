import { BudgetConflictError, BudgetValidationError } from './budget-errors.mjs';

export const RESERVATION_STATES = Object.freeze({
  RESERVED: 'reserved',
  CONSUMED: 'consumed',
  RELEASED: 'released',
  EXPIRED: 'expired',
});

const TRANSITIONS = Object.freeze({
  reserved: ['consumed', 'released', 'expired'],
  consumed: [],
  released: [],
  expired: [],
});

export function isReservationState(value) {
  return Object.values(RESERVATION_STATES).includes(value);
}

export function allowedReservationTransitions(state) {
  if (!isReservationState(state)) throw new BudgetValidationError(`Estado de reserva inválido: ${state}.`);
  return [...TRANSITIONS[state]];
}

export function canTransitionReservation(from, to) {
  return allowedReservationTransitions(from).includes(to);
}

export function assertReservationTransition(from, to) {
  if (!canTransitionReservation(from, to)) {
    throw new BudgetConflictError(`Transición de reserva inválida: ${from} -> ${to}.`, { from, to });
  }
  return true;
}

export function isTerminalReservationState(state) {
  return isReservationState(state) && TRANSITIONS[state].length === 0;
}
