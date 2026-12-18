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
    console.error('La migración debe ejecutarse con un rol migrador que sea propietario de los objetos o tenga privilegios equivalentes. El rol de runtime axiom_backend no es suficiente; en Supabase gestionado debe usarse el canal de migración autorizado del proyecto.');
  }
  process.exitCode = 1;
} finally {
  await pool.end();
}
