// services/i18n/bilingual-copy.mjs
const MESSAGES = {
  es: {
    missingOrgHeader: 'Falta la cabecera x-org-id o un token de sesión válido.',
    routeNotFound: 'Ruta no encontrada.',
    payloadTooLarge: 'El cuerpo de la solicitud excede el tamaño permitido.',
    invalidJson: 'JSON inválido en la solicitud.',
  },
  en: {
    missingOrgHeader: 'Missing x-org-id header or valid session token.',
    routeNotFound: 'Route not found.',
    payloadTooLarge: 'Request payload exceeds allowed limit.',
    invalidJson: 'Invalid JSON in request body.',
  },
};

export function resolveLanguage({ lang = null, headers = {} } = {}) {
  const candidate =
    lang ??
    headers['x-lang'] ??
    headers['X-Lang'] ??
    (typeof headers['accept-language'] === 'string' && headers['accept-language'].toLowerCase().startsWith('en')
      ? 'en'
      : 'es');
  return String(candidate).toLowerCase().startsWith('en') ? 'en' : 'es';
}

export function t(lang, key) {
  const resolved = resolveLanguage({ lang });
  return MESSAGES[resolved]?.[key] ?? MESSAGES.es[key] ?? key;
}
