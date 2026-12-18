import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

test('databaseOptions carga la CA propia desde DB_SSL_ROOT_CERT', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'axiom-ca-'));
  const certPath = path.join(dir, 'root.crt');
  const pem = '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n';
  fs.writeFileSync(certPath, pem);
  const options = databaseOptions({
    DATABASE_URL: 'postgres://localhost/axiom',
    DB_SSL: 'true',
    DB_SSL_ROOT_CERT: certPath,
  });
  assert.deepEqual(options.ssl, { rejectUnauthorized: true, ca: pem });
});

test('databaseOptions ignora DB_SSL_ROOT_CERT si DB_SSL no está activo', () => {
  const options = databaseOptions({
    DATABASE_URL: 'postgres://localhost/axiom',
    DB_SSL: 'false',
    DB_SSL_ROOT_CERT: '/nonexistent/root.crt',
  });
  assert.equal(options.ssl, undefined);
});

test('databaseOptions falla con un mensaje claro si la CA no existe o no es PEM', () => {
  assert.throws(
    () => databaseOptions({ DATABASE_URL: 'postgres://localhost/axiom', DB_SSL: 'true', DB_SSL_ROOT_CERT: '/nonexistent/root.crt' }),
    /DB_SSL_ROOT_CERT inválido .*ENOENT/,
  );
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'axiom-ca-'));
  const badPath = path.join(dir, 'bad.crt');
  fs.writeFileSync(badPath, 'not a certificate');
  assert.throws(
    () => databaseOptions({ DATABASE_URL: 'postgres://localhost/axiom', DB_SSL: 'true', DB_SSL_ROOT_CERT: badPath }),
    /no contiene un certificado PEM/,
  );
});
