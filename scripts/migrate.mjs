import { createDatabasePool, migrateDatabase } from '../src/app/database.mjs';

const pool = createDatabasePool();
if (!pool) {
  console.error('No se ejecutó la migración: define DATABASE_URL antes de continuar.');
  process.exit(1);
}

try {
  await migrateDatabase({ pool });
  console.log('Migración PostgreSQL aplicada correctamente.');
} catch (error) {
  console.error(`Migración PostgreSQL falló: ${error.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
