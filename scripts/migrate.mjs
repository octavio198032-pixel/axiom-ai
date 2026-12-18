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
  if (['42501', '42710'].includes(error.code) || /permission denied|must be owner/i.test(error.message)) {
    console.error('La migración debe ejecutarse con el rol axiom_owner (dueño del esquema), no con axiom_app. Ver db/roles.sql y db/grants.sql.');
  }
  process.exitCode = 1;
} finally {
  await pool.end();
}
