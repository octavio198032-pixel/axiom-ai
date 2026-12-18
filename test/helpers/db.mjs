// Helper para tests que usan usuarios semilla (en memoria) junto a PostgreSQL real:
// la organización de los usuarios semilla debe existir en la base.
import pg from 'pg';

export async function ensureOrg(orgId, name = 'test-org') {
  if (!process.env.DATABASE_URL) return;
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    await pool.query(`INSERT INTO organizations (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`, [orgId, name]);
  } finally {
    await pool.end();
  }
}

// Registra en PostgreSQL los usuarios semilla (los tests usan el servicio en memoria
// para autenticar, pero las FK projects.created_by / org_members exigen filas reales).
export async function ensureUsers(users) {
  if (!process.env.DATABASE_URL) return;
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    for (const u of users) {
      await pool.query(
        `INSERT INTO users (id, email, display_name, password_hash) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
        [u.id, u.email.toLowerCase(), u.displayName ?? u.email.split('@')[0], 'seed-not-for-login'],
      );
    }
  } finally {
    await pool.end();
  }
}
