import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseOptions } from '../../src/app/database.mjs';

test('databaseOptions devuelve null sin DATABASE_URL', () => {
  assert.equal(databaseOptions({}), null);
});

test('databaseOptions configura pool y SSL desde el entorno', () => {
  const options = databaseOptions({
    DATABASE_URL: 'postgres://localhost/axiom',
    DB_POOL_MAX: '5',
    DB_IDLE_TIMEOUT_MS: '1000',
    DB_SSL: 'true',
    DB_SSL_REJECT_UNAUTHORIZED: 'false',
  });
  assert.equal(options.connectionString, 'postgres://localhost/axiom');
  assert.equal(options.max, 5);
  assert.equal(options.idleTimeoutMillis, 1000);
  assert.deepEqual(options.ssl, { rejectUnauthorized: false });
});
