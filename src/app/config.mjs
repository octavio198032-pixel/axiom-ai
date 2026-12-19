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

  const nodeEnv = env.NODE_ENV ?? 'development';
  // El secreto de desarrollo solo está permitido en desarrollo local y pruebas.
  const developmentSecret = 'dev-session-secret-2026';
  const requiresExplicitSecret = ['production', 'staging', 'preview'].includes(nodeEnv);
  const sessionSecret = env.SESSION_SECRET ?? (requiresExplicitSecret ? null : developmentSecret);
  if (sessionSecret === null) {
    throw new Error(`SESSION_SECRET es obligatorio cuando NODE_ENV=${nodeEnv}.`);
  }
  if (requiresExplicitSecret && sessionSecret.length < MIN_SESSION_SECRET_LENGTH) {
    throw new Error(`En ${nodeEnv} SESSION_SECRET debe existir y tener al menos 32 caracteres.`);
  }

  return Object.freeze({
    nodeEnv: env.NODE_ENV ?? 'development',
    port,
    sessionSecret,
    allowedOrigins: Object.freeze(parseOrigins(env.ALLOWED_ORIGINS)),
  });
}

export const config = loadConfig();
