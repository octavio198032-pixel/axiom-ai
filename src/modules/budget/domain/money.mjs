const SCALE = 6;
const SCALE_FACTOR = 10n ** BigInt(SCALE);
const DECIMAL_PATTERN = /^(\d+)(?:\.(\d{1,6}))?$/;

export class MoneyValidationError extends Error {
  constructor(message, details = undefined) {
    super(message);
    this.name = 'MoneyValidationError';
    this.code = 'INVALID_MONEY';
    this.details = details;
  }
}

function parseMoney(value) {
  if (typeof value !== 'string') {
    throw new MoneyValidationError('El monto debe transportarse como string decimal.');
  }
  const text = value.trim();
  const match = DECIMAL_PATTERN.exec(text);
  if (!match) throw new MoneyValidationError(`Monto decimal inválido: ${value}.`);
  const fraction = (match[2] ?? '').padEnd(SCALE, '0');
  return BigInt(match[1]) * SCALE_FACTOR + BigInt(fraction || '0');
}

function formatUnits(units) {
  if (units < 0n) throw new MoneyValidationError('El monto no puede ser negativo.');
  const whole = units / SCALE_FACTOR;
  const fraction = (units % SCALE_FACTOR).toString().padStart(SCALE, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export function normalizeMoney(value, { allowZero = true } = {}) {
  const units = parseMoney(value);
  if (!allowZero && units === 0n) throw new MoneyValidationError('El monto debe ser positivo.');
  return formatUnits(units);
}

export function compareMoney(left, right) {
  const leftUnits = parseMoney(normalizeMoney(left));
  const rightUnits = parseMoney(normalizeMoney(right));
  return leftUnits < rightUnits ? -1 : leftUnits > rightUnits ? 1 : 0;
}

export function addMoney(left, right) {
  return formatUnits(parseMoney(normalizeMoney(left)) + parseMoney(normalizeMoney(right)));
}

export function subtractMoney(left, right) {
  const result = parseMoney(normalizeMoney(left)) - parseMoney(normalizeMoney(right));
  if (result < 0n) throw new MoneyValidationError('La resta produciría un monto negativo.');
  return formatUnits(result);
}

export function isPositiveMoney(value) {
  try {
    return parseMoney(normalizeMoney(value, { allowZero: false })) > 0n;
  } catch {
    return false;
  }
}

export const MONEY_SCALE = SCALE;
