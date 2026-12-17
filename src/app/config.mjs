import crypto from 'node:crypto';

const DEFAULT_PORT = 3000;
const MIN_SESSION_SECRET_LENGTH = 32;

function parseOrigins(value = '') {
  return String(value)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function loadConfig(env = process.env) {
  const port = Number(env.PORT ?? DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT debe ser un número entero entre 1 y 65535.');
  }

  const sessionSecret = env.SESSION_SECRET ?? (env.NODE_ENV === 'production' ? '' : crypto.randomBytes(48).toString('base64url'));
  if (typeof sessionSecret !== 'string' || sessionSecret.length < MIN_SESSION_SECRET_LENGTH) {
    throw new Error('SESSION_SECRET debe estar configurado y tener al menos 32 caracteres. En desarrollo sin variable se genera una clave efímera aleatoria.');
  }

  return Object.freeze({
    nodeEnv: env.NODE_ENV ?? 'development',
    port,
    sessionSecret,
    allowedOrigins: Object.freeze(parseOrigins(env.ALLOWED_ORIGINS)),
  });
}

export const config = loadConfig();
