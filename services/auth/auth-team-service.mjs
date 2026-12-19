// services/auth/auth-team-service.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { resolveLanguage } from '../i18n/bilingual-copy.mjs';

const VALID_PROJECT_ROLES = new Set(['developer', 'reviewer', 'viewer']);
const ROLE_HIERARCHY = { viewer: 1, reviewer: 2, developer: 3, admin: 4, owner: 5 };

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  assert.ok(typeof password === 'string' && password.length >= 12, 'La contraseña debe tener al menos 12 caracteres');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derivedBuf.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, keyBuf);
}

export function signSessionToken(payload, secret = process.env.SESSION_SECRET ?? 'dev-session-secret') {
  const sessionPayload = { ...payload, jti: payload?.jti ?? crypto.randomUUID() };
  const encoded = Buffer.from(JSON.stringify(sessionPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token, secret = process.env.SESSION_SECRET ?? 'dev-session-secret') {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!Number.isFinite(parsed.exp) || Date.now() >= parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export class AuthTeamService {
  constructor({
    pool = null,
    sessionSecret = process.env.SESSION_SECRET ?? 'dev-session-secret',
    seedUsers = [],
  } = {}) {
    this.pool = pool;
    this.sessionSecret = sessionSecret;
    this.usersByEmail = new Map();
    this.usersById = new Map();
    this.participantsByProject = new Map();

    for (const u of seedUsers) {
      const id = u.id ?? crypto.randomUUID();
      const record = {
        id,
        email: u.email.toLowerCase().trim(),
        displayName: u.displayName ?? u.email.split('@')[0],
        passwordHash: u.passwordHash ?? hashPassword(u.password ?? 'Secret123!'),
        orgId: u.orgId,
        orgRole: u.orgRole ?? 'developer',
        preferredLang: resolveLanguage({ lang: u.preferredLang ?? 'es' }),
      };
      this.usersByEmail.set(record.email, record);
      this.usersById.set(record.id, record);
    }
  }

  async registerUser({
    email,
    password,
    displayName,
    orgId,
    organizationName = null,
    createOrganization = false,
    preferredLang = 'es',
    lang = 'es',
  }) {
    const resolvedLang = resolveLanguage({ lang });
    const isEn = resolvedLang === 'en';

    assert.ok(email && typeof email === 'string' && email.includes('@'), isEn ? 'Valid email required' : 'Correo válido requerido');
    assert.ok(password && typeof password === 'string' && password.length >= 12, isEn ? 'Password must be at least 12 chars' : 'Contraseña de al menos 12 caracteres');
    assert.ok(orgId, isEn ? 'Organization context is required' : 'Contexto de organización requerido');

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = (displayName && displayName.trim()) || cleanEmail.split('@')[0];

    if (!this.pool) {
      if (this.usersByEmail.has(cleanEmail)) {
        const err = new Error(isEn ? 'Email already registered' : 'El correo ya está registrado');
        err.statusCode = 409;
        throw err;
      }

      const userId = crypto.randomUUID();
      const user = {
        id: userId,
        email: cleanEmail,
        displayName: cleanName,
        passwordHash: hashPassword(password),
        orgId,
        orgRole: createOrganization ? 'owner' : 'developer',
        preferredLang: resolvedLang,
      };

      this.usersByEmail.set(cleanEmail, user);
      this.usersById.set(userId, user);

      const token = signSessionToken(
        {
          userId: user.id,
          email: user.email,
          displayName: user.displayName,
          orgId: user.orgId,
          orgRole: user.orgRole,
          exp: Date.now() + 1000 * 60 * 60 * 8,
        },
        this.sessionSecret
      );

      return {
        token,
        user: {
          id: user.id,
          email: user.email,
          displayName: user.displayName,
          orgId: user.orgId,
          orgRole: user.orgRole,
          preferredLang: user.preferredLang,
        },
      };
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_org_id', $1, true), set_config('app.bootstrap', 'true', true)`, [orgId]);

      if (createOrganization) {
        await client.query(
          `INSERT INTO organizations (id, name)
           VALUES ($1, $2)
           ON CONFLICT (id) DO NOTHING`,
          [orgId, organizationName || cleanName],
        );
      }

      const pHash = hashPassword(password);
      const { rows } = await client.query(
        `INSERT INTO users (email, display_name, password_hash, preferred_lang)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO NOTHING
         RETURNING id, email, display_name, preferred_lang`,
        [cleanEmail, cleanName, pHash, resolvedLang]
      );

      if (rows.length === 0) {
        const err = new Error(isEn ? 'Email already registered' : 'El correo ya está registrado');
        err.statusCode = 409;
        throw err;
      }

      const user = rows[0];
      await client.query(
        `INSERT INTO org_members (org_id, user_id, org_role)
         VALUES ($1, $2, $3)
         ON CONFLICT (org_id, user_id) DO NOTHING`,
        [orgId, user.id, createOrganization ? 'owner' : 'developer']
      );

      await client.query('COMMIT');

      const token = signSessionToken(
        {
          userId: user.id,
          email: user.email,
          displayName: user.display_name,
          orgId,
          orgRole: createOrganization ? 'owner' : 'developer',
          exp: Date.now() + 1000 * 60 * 60 * 8,
        },
        this.sessionSecret
      );

      return {
        token,
        user: {
          id: user.id,
          email: user.email,
          displayName: user.display_name,
          orgId,
          orgRole: createOrganization ? 'owner' : 'developer',
          preferredLang: resolveLanguage({ lang: user.preferred_lang ?? resolvedLang }),
        },
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async login({ email, password, orgId = null, lang = 'es' }) {
    const resolvedLang = resolveLanguage({ lang });
    const isEn = resolvedLang === 'en';
    assert.ok(email && typeof email === 'string', isEn ? 'Email is required' : 'El correo es obligatorio');
    assert.ok(password && typeof password === 'string', isEn ? 'Password is required' : 'La contraseña es obligatoria');

    const normalizedEmail = email.trim().toLowerCase();

    if (!this.pool) {
      const user = this.usersByEmail.get(normalizedEmail);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        const err = new Error(isEn ? 'Invalid email or password' : 'Correo o contraseña inválidos');
        err.statusCode = 401;
        throw err;
      }

      // El modo en memoria solo conoce la pertenencia almacenada del usuario.
      // Rechaza cualquier intento de seleccionar otra organización.
      if (orgId && orgId !== user.orgId) {
        const err = new Error(isEn ? 'User is not a member of this organization' : 'El usuario no pertenece a esta organización');
        err.statusCode = 403;
        throw err;
      }
      const activeOrgId = user.orgId;
      const token = signSessionToken(
        {
          userId: user.id,
          email: user.email,
          displayName: user.displayName,
          orgId: activeOrgId,
          orgRole: user.orgRole,
          exp: Date.now() + 1000 * 60 * 60 * 8,
        },
        this.sessionSecret
      );

      return {
        token,
        user: {
          id: user.id,
          email: user.email,
          displayName: user.displayName,
          orgId: activeOrgId,
          orgRole: user.orgRole,
          preferredLang: user.preferredLang ?? resolvedLang,
        },
      };
    }

    const client = await this.pool.connect();
    try {
      const { rows } = await client.query(
        `SELECT id, email, display_name, password_hash, preferred_lang, org_id, org_role
           FROM auth_lookup_user_by_email($1)
          ORDER BY org_id ASC`,
        [normalizedEmail]
      );

      if (rows.length === 0 || !verifyPassword(password, rows[0].password_hash)) {
        const err = new Error(isEn ? 'Invalid email or password' : 'Correo o contraseña inválidos');
        err.statusCode = 401;
        throw err;
      }

      const row = orgId ? rows.find((candidate) => candidate.org_id === orgId) : rows[0];
      if (!row) {
        const err = new Error(isEn ? 'User is not a member of this organization' : 'El usuario no pertenece a esta organización');
        err.statusCode = 403;
        throw err;
      }
      const token = signSessionToken(
        {
          userId: row.id,
          email: row.email,
          displayName: row.display_name,
          orgId: row.org_id,
          orgRole: row.org_role,
          exp: Date.now() + 1000 * 60 * 60 * 8,
        },
        this.sessionSecret
      );

      return {
        token,
        user: {
          id: row.id,
          email: row.email,
          displayName: row.display_name,
          orgId: row.org_id,
          orgRole: row.org_role,
          preferredLang: resolveLanguage({ lang: row.preferred_lang ?? resolvedLang }),
        },
      };
    } finally {
      client.release();
    }
  }

  async getActiveMembership({ userId, orgId, email }) {
    if (!userId || !orgId) return null;
    if (!this.pool) {
      const user = this.usersById.get(userId);
      return user?.orgId === orgId
        ? { userId: user.id, orgId: user.orgId, orgRole: user.orgRole }
        : null;
    }

    const client = await this.pool.connect();
    try {
      const { rows } = await client.query(
        `SELECT id AS user_id, org_id, org_role
           FROM auth_lookup_user_by_email($1)
          WHERE id = $2 AND org_id = $3
          LIMIT 1`,
        [email, userId, orgId],
      );
      const row = rows[0];
      return row ? { userId: row.user_id, orgId: row.org_id, orgRole: row.org_role } : null;
    } finally {
      client.release();
    }
  }

  async addProjectParticipant({
    orgId,
    projectId,
    actorUserId,
    actorRole = 'developer',
    participantEmail,
    participantName = null,
    participantRole = 'developer',
    lang = 'es',
  }) {
    const resolvedLang = resolveLanguage({ lang });
    const isEn = resolvedLang === 'en';

    assert.ok(orgId, isEn ? 'orgId is required' : 'orgId es obligatorio');
    assert.ok(projectId, isEn ? 'projectId is required' : 'projectId es obligatorio');
    assert.ok(actorUserId, isEn ? 'actorUserId is required' : 'actorUserId es obligatorio');
    assert.ok(
      participantEmail && participantEmail.includes('@'),
      isEn ? 'Valid participant email is required' : 'Se requiere un correo válido para el participante'
    );
    assert.ok(
      VALID_PROJECT_ROLES.has(participantRole),
      isEn ? 'Invalid participant role' : 'Rol de participante no válido'
    );

    if (!['owner', 'admin', 'developer'].includes(actorRole)) {
      const err = new Error(
        isEn
          ? 'Only a developer or organization owner can add team participants'
          : 'Solo un desarrollador o propietario de la organización puede agregar participantes'
      );
      err.statusCode = 403;
      throw err;
    }

    const actorPower = ROLE_HIERARCHY[actorRole] ?? 1;
    const requestedPower = ROLE_HIERARCHY[participantRole] ?? 1;
    if (!['owner', 'admin', 'developer'].includes(actorRole) || requestedPower > actorPower) {
      const err = new Error(
        isEn
          ? `Insufficient permissions to assign role "${participantRole}".`
          : `Permisos insuficientes para asignar el rol "${participantRole}".`
      );
      err.statusCode = 403;
      throw err;
    }

    const cleanEmail = participantEmail.trim().toLowerCase();
    const cleanName = (participantName && participantName.trim()) || cleanEmail.split('@')[0];

    if (!this.pool) {
      let memberUser = this.usersByEmail.get(cleanEmail);
      if (!memberUser) {
        memberUser = {
          id: crypto.randomUUID(),
          email: cleanEmail,
          displayName: cleanName,
          orgId,
          orgRole: participantRole,
          preferredLang: resolvedLang,
        };
        this.usersByEmail.set(cleanEmail, memberUser);
        this.usersById.set(memberUser.id, memberUser);
      }

      const key = `${orgId}:${projectId}`;
      const list = this.participantsByProject.get(key) ?? [];
      const existingIdx = list.findIndex((p) => p.userId === memberUser.id);
      const entry = {
        id: existingIdx >= 0 ? list[existingIdx].id : crypto.randomUUID(),
        orgId,
        projectId,
        userId: memberUser.id,
        email: memberUser.email,
        displayName: memberUser.displayName,
        role: participantRole,
        addedByUserId: actorUserId,
        updatedAt: new Date().toISOString(),
      };

      if (existingIdx >= 0) {
        list[existingIdx] = entry;
      } else {
        list.push(entry);
      }
      this.participantsByProject.set(key, list);

      return {
        participant: entry,
        messagePlain: isEn
          ? `${entry.displayName} (${entry.email}) added to project as ${entry.role}.`
          : `${entry.displayName} (${entry.email}) agregado al proyecto con rol ${entry.role}.`,
      };
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_org_id', $1, true), set_config('app.bootstrap', 'true', true)`, [orgId]);

      const { rows: userRows } = await client.query(
        `INSERT INTO users (email, display_name, password_hash, preferred_lang)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO UPDATE
           SET display_name = COALESCE(NULLIF($2, ''), users.display_name)
         RETURNING id, email, display_name`,
        [cleanEmail, cleanName, hashPassword(crypto.randomBytes(12).toString('hex')), resolvedLang]
      );
      const targetUser = userRows[0];

      const orgRoleForParticipant = participantRole === 'developer' ? 'developer' : participantRole;
      await client.query(
        `INSERT INTO org_members (org_id, user_id, org_role)
         VALUES ($1, $2, $3)
         ON CONFLICT (org_id, user_id) DO NOTHING`,
        [orgId, targetUser.id, orgRoleForParticipant]
      );

      const { rows: partRows } = await client.query(
        `INSERT INTO project_participants (org_id, project_id, user_id, participant_role, added_by_user_id)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (project_id, user_id) DO UPDATE
           SET participant_role = EXCLUDED.participant_role,
               added_by_user_id = EXCLUDED.added_by_user_id
         RETURNING id, user_id, participant_role, created_at`,
        [orgId, projectId, targetUser.id, participantRole, actorUserId]
      );

      await client.query('COMMIT');

      const participant = {
        id: partRows[0].id,
        orgId,
        projectId,
        userId: targetUser.id,
        email: targetUser.email,
        displayName: targetUser.display_name,
        role: partRows[0].participant_role,
        addedByUserId: actorUserId,
      };

      return {
        participant,
        messagePlain: isEn
          ? `${participant.displayName} (${participant.email}) added to project as ${participant.role}.`
          : `${participant.displayName} (${participant.email}) agregado al proyecto con rol ${participant.role}.`,
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async listProjectParticipants({ orgId, projectId }) {
    assert.ok(orgId, 'orgId es obligatorio');
    assert.ok(projectId, 'projectId es obligatorio');

    if (!this.pool) {
      return this.participantsByProject.get(`${orgId}:${projectId}`) ?? [];
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_org_id', $1, true), set_config('app.bootstrap', 'true', true)`, [orgId]);
      const { rows } = await client.query(
        `SELECT pp.id, pp.org_id, pp.project_id, pp.user_id, pp.participant_role AS role,
                u.email, u.display_name
         FROM project_participants pp
         JOIN users u ON u.id = pp.user_id
         WHERE pp.org_id = $1 AND pp.project_id = $2
         ORDER BY pp.created_at ASC`,
        [orgId, projectId]
      );
      await client.query('COMMIT');
      return rows.map((r) => ({
        id: r.id,
        orgId: r.org_id,
        projectId: r.project_id,
        userId: r.user_id,
        email: r.email,
        displayName: r.display_name,
        role: r.role,
      }));
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}
