import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CORE_API_VERSION,
  createAuditEvent,
  createRequestContext,
  createStructuredLogger,
  withTenantContext,
} from '../../src/app/core-contracts.mjs';

test('core contracts: request context is immutable and carries stable identity', () => {
  const context = createRequestContext({ requestId: 'req-test-01', method: 'POST', path: '/api/projects' });
  assert.deepEqual(context, {
    requestId: 'req-test-01',
    method: 'POST',
    path: '/api/projects',
    receivedAt: context.receivedAt,
    organizationId: null,
    projectId: null,
    userId: null,
  });
  assert.equal(Object.isFrozen(context), true);
  assert.throws(() => createRequestContext({ method: 'post' }), /mayúsculas/);
  assert.throws(() => createRequestContext({ path: 'api/projects' }), /comenzar/);
});

test('core contracts: tenant context and audit event preserve organization scope', () => {
  const tenantContext = withTenantContext(
    createRequestContext({ requestId: 'req-tenant-01', path: '/api/projects/one' }),
    { organizationId: 'org-1', projectId: 'project-1', userId: 'user-1' },
  );
  const event = createAuditEvent({
    context: tenantContext,
    action: 'project.updated',
    resourceId: 'project-1',
    metadata: { changedFields: ['name'] },
  });
  assert.equal(event.requestId, 'req-tenant-01');
  assert.equal(event.organizationId, 'org-1');
  assert.equal(event.projectId, 'project-1');
  assert.equal(event.actorUserId, 'user-1');
  assert.equal(Object.isFrozen(event), true);
  assert.equal(Object.isFrozen(event.metadata), true);
  assert.throws(() => createAuditEvent({ context: createRequestContext(), action: 'project.updated' }), /organizationId/);
});

test('core contracts: structured logger emits JSON through injected sink', () => {
  const entries = [];
  const logger = createStructuredLogger({ sink: { info: (line) => entries.push(JSON.parse(line)) } });
  const returned = logger.info('core.started', { requestId: 'req-logger-01' });
  assert.equal(returned.event, 'core.started');
  assert.equal(returned.level, 'info');
  assert.equal(entries[0].requestId, 'req-logger-01');
  assert.match(entries[0].timestamp, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(CORE_API_VERSION, 'v1');
});
