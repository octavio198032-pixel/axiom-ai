import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function databaseOptions(env = process.env) {
  if (!env.DATABASE_URL) return null;
  return {
    connectionString: env.DATABASE_URL,
    max: Number(env.DB_POOL_MAX ?? 10),
    idleTimeoutMillis: Number(env.DB_IDLE_TIMEOUT_MS ?? 30_000),
    ...(env.DB_SSL === 'true' ? { ssl: { rejectUnauthorized: env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' } } : {}),
  };
}

export function createDatabasePool(env = process.env) {
  const options = databaseOptions(env);
  return options ? new Pool(options) : null;
}

export async function migrateDatabase({ pool, schemaPath = path.join(projectRoot, 'db/schema.sql') } = {}) {
  if (!pool) throw new Error('DATABASE_URL es obligatorio para ejecutar las migraciones.');
  const schema = await fs.readFile(schemaPath, 'utf8');
  const budgetLifecycleMigration = await fs.readFile(
    path.join(projectRoot, 'db/migrations/20261218_budget_reservation_lifecycle.sql'),
    'utf8',
  );
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('axiom:schema:migration'))");
    await client.query(schema);
    await client.query(budgetLifecycleMigration);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
