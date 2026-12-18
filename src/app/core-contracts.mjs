import crypto from 'node:crypto';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const AUDIT_ACTION_PATTERN = /^[a-z][a-z0-9_.:-]{1,127}$/;

function freezeRecord(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) freezeRecord(child);
  return Object.freeze(value);
}

export function createRequestContext({
  requestId = crypto.randomUUID(),
  method = 'GET',
  path = '/',
  receivedAt = new Date().toISOString(),
  organizationId = null,
  projectId = null,
  userId = null,
} = {}) {
  if (typeof requestId !== 'string' || !REQUEST_ID_PATTERN.test(requestId)) {
    throw new TypeError('requestId debe ser un identificador válido.');
  }
  if (typeof method !== 'string' || !/^[A-Z]+$/.test(method)) {
    throw new TypeError('method debe ser un método HTTP en mayúsculas.');
  }
  if (typeof path !== 'string' || !path.startsWith('/')) {
    throw new TypeError('path debe comenzar con /.');
  }
  return Object.freeze({
    requestId,
    method,
    path,
    receivedAt,
    organizationId,
    projectId,
    userId,
  });
}

export function withTenantContext(context, { organizationId, projectId = null, userId = null } = {}) {
  if (!context || typeof context !== 'object') throw new TypeError('context es obligatorio.');
  if (typeof organizationId !== 'string' || organizationId.length === 0) {
    throw new TypeError('organizationId es obligatorio para un contexto multi-tenant.');
  }
  return createRequestContext({
    ...context,
    organizationId,
    projectId,
    userId,
  });
}

export function createAuditEvent({
  context,
  action,
  resourceId = null,
  metadata = {},
  outcome = 'success',
  occurredAt = new Date().toISOString(),
} = {}) {
  if (!context?.requestId) throw new TypeError('context con requestId es obligatorio.');
  if (typeof context.organizationId !== 'string' || context.organizationId.length === 0) {
    throw new TypeError('organizationId es obligatorio para auditar una operación.');
  }
  if (typeof action !== 'string' || !AUDIT_ACTION_PATTERN.test(action)) {
    throw new TypeError('action debe ser un nombre de evento válido.');
  }
  if (!['success', 'failure', 'denied'].includes(outcome)) {
    throw new TypeError('outcome no reconocido.');
  }
  return freezeRecord({
    id: crypto.randomUUID(),
    requestId: context.requestId,
    organizationId: context.organizationId,
    projectId: context.projectId,
    actorUserId: context.userId,
    action,
    resourceId,
    outcome,
    metadata: { ...metadata },
    occurredAt,
  });
}

export function createStructuredLogger({ sink = console } = {}) {
  const write = (level, event, fields = {}) => {
    const entry = {
      level,
      event,
      timestamp: new Date().toISOString(),
      ...fields,
    };
    const method = typeof sink[level] === 'function' ? level : 'log';
    sink[method](JSON.stringify(entry));
    return entry;
  };
  return Object.freeze({
    debug: (event, fields) => write('debug', event, fields),
    info: (event, fields) => write('info', event, fields),
    warn: (event, fields) => write('warn', event, fields),
    error: (event, fields) => write('error', event, fields),
  });
}

export const CORE_API_VERSION = 'v1';
