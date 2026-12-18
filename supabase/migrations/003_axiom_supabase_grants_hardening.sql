-- 003_axiom_supabase_grants_hardening.sql
-- Adaptación de db/roles.sql + db/grants.sql para Supabase.
--
-- Motivo: Supabase otorga por defecto a anon/authenticated/service_role DML sobre
-- tablas nuevas en `public` y EXECUTE (vía PUBLIC) sobre funciones nuevas. AXIOM
-- no usa el Data API: su backend Node.js conecta con el rol axiom_app y confía en
-- RLS forzada por app.current_org_id. Esta migración cierra esa exposición.
--
-- Diferencias deliberadas con el despliegue autoalojado:
--   * axiom_app es NOLOGIN en este entorno de desarrollo; las pruebas de aislamiento
--     se ejecutan con SET LOCAL ROLE. Para conectar el backend hace falta un rol con
--     LOGIN y contraseña creado por el operador (nunca desde el repositorio).
--   * No se crea axiom_owner: el migrador es `postgres` (Supabase) y no se le
--     concede BYPASSRLS a ningún rol de aplicación.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'axiom_app') THEN
    CREATE ROLE axiom_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;
-- Nota: Supabase ejecuta migraciones con `postgres`, que no es superusuario real.
-- NOSUPERUSER/NOBYPASSRLS ya son el valor por defecto del CREATE ROLE y ALTER ROLE
-- no puede reafirmarlos aquí (ERROR 42501). Se verifica su ausencia en las pruebas.
ALTER ROLE axiom_app NOLOGIN NOINHERIT;

-- 1. Revocar exposición del Data API en objetos existentes.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SCHEMA public FROM PUBLIC;

-- 2. Sin grants automáticos para objetos futuros creados por el migrador postgres.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- 3. Grants mínimos para axiom_app (equivalente a db/grants.sql).
GRANT USAGE ON SCHEMA public TO axiom_app;

-- Identidad: sin SELECT directo sobre users/organizations salvo lo declarado abajo.
REVOKE ALL ON organizations, users FROM axiom_app;
GRANT INSERT, SELECT, UPDATE ON organizations, users TO axiom_app;
GRANT INSERT, SELECT ON org_members TO axiom_app;
GRANT SELECT, INSERT, DELETE ON revoked_sessions TO axiom_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  projects, project_participants, sandbox_snapshots, ai_proposals, credit_ledger,
  immutable_audit_logs, ai_operations, budgets, notifications, workflows,
  engine_tasks, engine_task_events, generated_artifacts, budget_reservations,
  event_outbox, workflow_locks, engine_repair_proposals
TO axiom_app;

-- 4. Funciones: solo axiom_app (la aplicación) y postgres (migrador).
GRANT EXECUTE ON FUNCTION auth_lookup_user_by_email(TEXT) TO axiom_app;
GRANT EXECUTE ON FUNCTION auth_current_org_id() TO axiom_app;
GRANT EXECUTE ON FUNCTION auth_current_user_id() TO axiom_app;
GRANT EXECUTE ON FUNCTION reserve_budget(UUID, UUID, UUID, NUMERIC, INTEGER) TO axiom_app;
GRANT EXECUTE ON FUNCTION reserve_budget_lifecycle(UUID, UUID, UUID, NUMERIC, INTEGER, JSONB) TO axiom_app;
GRANT EXECUTE ON FUNCTION consume_budget_reservation(UUID, UUID, UUID, NUMERIC, INTEGER, TEXT, TEXT) TO axiom_app;
GRANT EXECUTE ON FUNCTION release_budget_reservation(UUID, UUID, TEXT) TO axiom_app;
GRANT EXECUTE ON FUNCTION expire_budget_reservations(INTEGER) TO axiom_app;
GRANT EXECUTE ON FUNCTION reconcile_orphaned_ai_operations(INTEGER, INTEGER) TO axiom_app;

REVOKE CREATE ON SCHEMA public FROM axiom_app;

-- 5. search_path fijo en funciones auxiliares (advisor: function_search_path_mutable).
-- Semántica idéntica a db/schema.sql; solo se añade SET search_path.
CREATE OR REPLACE FUNCTION auth_current_org_id() RETURNS UUID
LANGUAGE SQL STABLE SET search_path = pg_catalog, public AS $$
  SELECT NULLIF(current_setting('app.current_org_id', true), '')::UUID;
$$;

CREATE OR REPLACE FUNCTION auth_current_user_id() RETURNS UUID
LANGUAGE SQL STABLE SET search_path = pg_catalog, public AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::UUID;
$$;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER SET search_path = pg_catalog, public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION prevent_immutable_audit_mutation() RETURNS trigger
SET search_path = pg_catalog, public AS $$
BEGIN
  RAISE EXCEPTION 'immutable_audit_logs es de solo inserción';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION reserve_budget(p_org_id UUID, p_reservation_id UUID, p_operation_id UUID, p_amount NUMERIC, p_ttl_seconds INTEGER DEFAULT 900)
RETURNS BOOLEAN LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE b budgets%ROWTYPE; reserved NUMERIC;
BEGIN
  IF p_amount <= 0 THEN RETURN FALSE; END IF;
  SELECT * INTO b FROM budgets WHERE org_id = p_org_id FOR UPDATE;
  IF NOT FOUND THEN RETURN FALSE; END IF;
  SELECT COALESCE(SUM(amount_usd),0) INTO reserved FROM budget_reservations
    WHERE org_id = p_org_id AND status = 'reserved' AND expires_at > now();
  IF reserved + p_amount > b.daily_budget_usd THEN RETURN FALSE; END IF;
  INSERT INTO budget_reservations(id, org_id, operation_id, amount_usd, expires_at)
    VALUES (p_reservation_id, p_org_id, p_operation_id, p_amount, now() + make_interval(secs => p_ttl_seconds))
    ON CONFLICT (org_id, operation_id) DO NOTHING;
  RETURN FOUND;
END $$;

-- Re-declaración de CREATE OR REPLACE reinicia los grants a los de PUBLIC: restablecer mínimo.
REVOKE ALL ON FUNCTION auth_current_org_id() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION auth_current_user_id() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION set_updated_at() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION prevent_immutable_audit_mutation() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION reserve_budget(UUID, UUID, UUID, NUMERIC, INTEGER) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth_current_org_id() TO axiom_app;
GRANT EXECUTE ON FUNCTION auth_current_user_id() TO axiom_app;
GRANT EXECUTE ON FUNCTION reserve_budget(UUID, UUID, UUID, NUMERIC, INTEGER) TO axiom_app;
