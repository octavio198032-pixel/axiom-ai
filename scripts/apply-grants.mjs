import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabasePool } from '../src/app/database.mjs';

const pool = createDatabasePool();
if (!pool) {
  console.error('No se aplicaron grants: define DATABASE_URL antes de continuar.');
  process.exit(1);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
try {
  const sql = await fs.readFile(path.join(root, 'db/grants.sql'), 'utf8');
  await pool.query(sql);
  console.log('Grants PostgreSQL aplicados correctamente.');
} catch (error) {
  console.error(`Aplicación de grants falló: ${error.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
