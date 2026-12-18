-- supabase/tests/rls_isolation.sql
-- Pruebas de aislamiento multitenant y de superficie de permisos de AXIOM en Supabase.
--
-- Se ejecuta como `postgres` (Supabase) dentro de UNA transacción que termina en ROLLBACK:
-- no deja datos ni roles de prueba en el proyecto. axiom_app es NOLOGIN en desarrollo, por lo
-- que se simula la sesión del backend con SET LOCAL ROLE axiom_app + set_config('app.current_org_id').
--
-- Uso local (con credenciales del operador):
--   psql "postgresql://postgres:<pw>@<host>:5432/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/rls_isolation.sql
-- La última consulta devuelve una fila por aserción: FAIL solo si expected <> actual.

BEGIN;

-- Organización A (tenant bajo prueba) y organización B (otro tenant).
INSERT INTO organizations (id, name) VALUES
  ('a0000000-0000-0000-0000-0000000000a1', 'Tenant A'),
  ('b0000000-0000-0000-0000-0000000000b1', 'Tenant B');
INSERT INTO users (id, email, display_name, password_hash) VALUES
  ('a0000000-0000-0000-0000-0000000000a2', 'rls-a@test.local', 'User A', 'fake-hash');
INSERT INTO org_members (org_id, user_id, org_role) VALUES
  ('a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000a2', 'developer');
INSERT INTO projects (id, org_id, name) VALUES
  ('a0000000-0000-0000-0000-0000000000a3', 'a0000000-0000-0000-0000-0000000000a1', 'Project A'),
  ('b0000000-0000-0000-0000-0000000000b3', 'b0000000-0000-0000-0000-0000000000b1', 'Project B');
INSERT INTO budgets (org_id, monthly_budget_usd, daily_budget_usd, max_operation_cost_usd) VALUES
  ('a0000000-0000-0000-0000-0000000000a1', 5, 0.3, 1);
INSERT INTO ai_operations (operation_id, org_id, user_id, project_id, task, status) VALUES
  ('a0000000-0000-0000-0000-0000000000a4', 'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-0000000000a3', 'general', 'running'),
  ('a0000000-0000-0000-0000-0000000000a6', 'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-0000000000a3', 'general', 'running'),
  ('a0000000-0000-0000-0000-0000000000a8', 'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-0000000000a3', 'general', 'running');
INSERT INTO immutable_audit_logs (org_id, action, payload_sha256) VALUES
  ('a0000000-0000-0000-0000-0000000000a1', 'test.audit', repeat('a', 64));

CREATE TEMP TABLE rls_results (n serial, test text, expected text, actual text);
GRANT ALL ON rls_results TO axiom_app;
GRANT ALL ON SEQUENCE rls_results_n_seq TO axiom_app;

SET LOCAL ROLE axiom_app;
SELECT set_config('app.current_org_id', 'a0000000-0000-0000-0000-0000000000a1', true);
SELECT set_config('app.current_user_id', 'a0000000-0000-0000-0000-0000000000a2', true);

DO $t$
DECLARE v text; ok boolean; rc integer;
BEGIN
  -- 01: solo se ve la organización propia
  SELECT string_agg(id::text, ',') INTO v FROM organizations;
  INSERT INTO rls_results (test, expected, actual) VALUES ('organizations: solo tenant A', 'a0000000-0000-0000-0000-0000000000a1', v);

  -- 02: solo se ven proyectos propios
  SELECT string_agg(id::text, ',') INTO v FROM projects;
  INSERT INTO rls_results (test, expected, actual) VALUES ('projects: solo Project A', 'a0000000-0000-0000-0000-0000000000a3', v);

  -- 03: no se ven proyectos del tenant B
  SELECT count(*)::text INTO v FROM projects WHERE org_id = 'b0000000-0000-0000-0000-0000000000b1';
  INSERT INTO rls_results (test, expected, actual) VALUES ('projects: 0 filas de tenant B', '0', v);

  -- 04: no se pueden crear proyectos para otro tenant (WITH CHECK)
  ok := false;
  BEGIN
    INSERT INTO projects (org_id, name) VALUES ('b0000000-0000-0000-0000-0000000000b1', 'Injected');
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN ok := true;
  END;
  INSERT INTO rls_results (test, expected, actual) VALUES ('projects: INSERT en tenant B rechazado', 'true', ok::text);

  -- 05: INSERT en el tenant propio permitido
  ok := false;
  BEGIN
    INSERT INTO projects (org_id, name) VALUES ('a0000000-0000-0000-0000-0000000000a1', 'Own project');
    ok := true;
  EXCEPTION WHEN OTHERS THEN ok := false;
  END;
  INSERT INTO rls_results (test, expected, actual) VALUES ('projects: INSERT en tenant A permitido', 'true', ok::text);

  -- 06: UPDATE/DELETE sobre datos de otro tenant no afecta filas
  UPDATE projects SET name = 'hacked' WHERE org_id = 'b0000000-0000-0000-0000-0000000000b1';
  GET DIAGNOSTICS rc = ROW_COUNT;
  INSERT INTO rls_results (test, expected, actual) VALUES ('projects: UPDATE tenant B afecta 0 filas', '0', rc::text);

  -- 07: membresías y usuarios limitados al tenant
  SELECT count(*)::text INTO v FROM org_members;
  INSERT INTO rls_results (test, expected, actual) VALUES ('org_members: 1 fila', '1', v);
  SELECT count(*)::text INTO v FROM users;
  INSERT INTO rls_results (test, expected, actual) VALUES ('users: 1 fila (miembro de A)', '1', v);

  -- 08: lookup de login disponible para el backend
  SELECT (id::text || '|' || org_id::text) INTO v FROM auth_lookup_user_by_email('rls-a@test.local');
  INSERT INTO rls_results (test, expected, actual) VALUES ('auth_lookup_user_by_email', 'a0000000-0000-0000-0000-0000000000a2|a0000000-0000-0000-0000-0000000000a1', v);

  -- 09: sin contexto de organización no se ve nada (fail-closed)
  PERFORM set_config('app.current_org_id', '', true);
  SELECT count(*)::text INTO v FROM projects;
  INSERT INTO rls_results (test, expected, actual) VALUES ('sin app.current_org_id: 0 filas', '0', v);
  PERFORM set_config('app.current_org_id', 'a0000000-0000-0000-0000-0000000000a1', true);

  -- 10: auditoría inmutable (solo inserción)
  ok := false;
  BEGIN
    UPDATE immutable_audit_logs SET action = 'tampered';
  EXCEPTION WHEN raise_exception THEN ok := true;
  END;
  INSERT INTO rls_results (test, expected, actual) VALUES ('audit: UPDATE bloqueado por trigger', 'true', ok::text);
  ok := false;
  BEGIN
    DELETE FROM immutable_audit_logs;
  EXCEPTION WHEN raise_exception THEN ok := true;
  END;
  INSERT INTO rls_results (test, expected, actual) VALUES ('audit: DELETE bloqueado por trigger', 'true', ok::text);

  -- 11: ciclo de vida de reservas — reserva válida
  SELECT reserved::text || '|' || reason INTO v FROM reserve_budget_lifecycle(
    'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000a5',
    'a0000000-0000-0000-0000-0000000000a4', 0.25, 900, '{"test":true}'::jsonb);
  INSERT INTO rls_results (test, expected, actual) VALUES ('budget: reserva 0.25 USD', 'true|reserved', v);

  -- 13: SECURITY DEFINER no permite cambiar de organización mediante p_org_id
  ok := false;
  BEGIN
    PERFORM reserve_budget_lifecycle(
      'b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-0000000000b5',
      'b0000000-0000-0000-0000-0000000000b4', 0.05, 900, '{}'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN ok := true;
  END;
  INSERT INTO rls_results (test, expected, actual) VALUES ('budget: reserva cross-tenant rechazada', 'true', ok::text);

  ok := false;
  BEGIN
    PERFORM consume_budget_reservation(
      'b0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a5',
      'a0000000-0000-0000-0000-0000000000a4', 0.10, 120, 'openai', 'gpt-test');
  EXCEPTION WHEN insufficient_privilege THEN ok := true;
  END;
  INSERT INTO rls_results (test, expected, actual) VALUES ('budget: consume cross-tenant rechazado', 'true', ok::text);

  ok := false;
  BEGIN
    PERFORM release_budget_reservation(
      'b0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a5', 'cancel');
  EXCEPTION WHEN insufficient_privilege THEN ok := true;
  END;
  INSERT INTO rls_results (test, expected, actual) VALUES ('budget: release cross-tenant rechazado', 'true', ok::text);

  -- 16: reserva idempotente por operation_id
  SELECT reason INTO v FROM reserve_budget_lifecycle(
    'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000a5',
    'a0000000-0000-0000-0000-0000000000a4', 0.25, 900, '{}'::jsonb);
  INSERT INTO rls_results (test, expected, actual) VALUES ('budget: reserva duplicada', 'already_reserved', v);

  -- 17: límite diario (0.25 reservado + 0.10 > 0.30)
  SELECT reason INTO v FROM reserve_budget_lifecycle(
    'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000a7',
    'a0000000-0000-0000-0000-0000000000a6', 0.10, 900, '{}'::jsonb);
  INSERT INTO rls_results (test, expected, actual) VALUES ('budget: límite diario', 'daily_limit', v);

  -- 18: límite por operación (2 USD > 1 USD)
  SELECT reason INTO v FROM reserve_budget_lifecycle(
    'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000a9',
    'a0000000-0000-0000-0000-0000000000a8', 2, 900, '{}'::jsonb);
  INSERT INTO rls_results (test, expected, actual) VALUES ('budget: límite por operación', 'operation_limit', v);

  -- 19: liquidación con costo real menor → devuelve el excedente
  SELECT status || '|' || released_amount_usd::text || '|' || reason INTO v FROM consume_budget_reservation(
    'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000a5',
    'a0000000-0000-0000-0000-0000000000a4', 0.10, 120, 'openai', 'gpt-test');
  INSERT INTO rls_results (test, expected, actual) VALUES ('budget: consume devuelve 0.15', 'consumed|0.150000|consumed', v);

  -- 20: exactamente un asiento de ledger por reserva
  SELECT count(*)::text INTO v FROM credit_ledger WHERE reservation_id = 'a0000000-0000-0000-0000-0000000000a5';
  INSERT INTO rls_results (test, expected, actual) VALUES ('ledger: 1 asiento por reserva', '1', v);

  -- 21: liquidación repetida → already_settled (sin duplicar ledger)
  SELECT reason INTO v FROM consume_budget_reservation(
    'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000a5',
    'a0000000-0000-0000-0000-0000000000a4', 0.10, 120, 'openai', 'gpt-test');
  INSERT INTO rls_results (test, expected, actual) VALUES ('budget: liquidación repetida', 'already_settled', v);

  -- 22: liberación idempotente
  SELECT reason INTO v FROM release_budget_reservation(
    'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000a5', 'cancel');
  INSERT INTO rls_results (test, expected, actual) VALUES ('budget: liberar reserva liquidada', 'already_terminal', v);

  -- 23: expiración de TTL vencido
  INSERT INTO budget_reservations (id, org_id, operation_id, amount_usd, status, expires_at)
  VALUES ('a0000000-0000-0000-0000-0000000000aa', 'a0000000-0000-0000-0000-0000000000a1',
          'a0000000-0000-0000-0000-0000000000ab', 0.05, 'reserved', now() - interval '1 minute');
  SELECT expired_count >= 1 INTO ok FROM expire_budget_reservations(10);
  INSERT INTO rls_results (test, expected, actual) VALUES ('budget: expira TTL vencido', 'true', ok::text);

  -- 24: outbox emitido para consumo/expiración
  SELECT (count(*) > 0)::text INTO v FROM event_outbox WHERE org_id = 'a0000000-0000-0000-0000-0000000000a1';
  INSERT INTO rls_results (test, expected, actual) VALUES ('event_outbox: eventos emitidos', 'true', v);
END $t$;

-- 21-23: el Data API (anon/authenticated/service_role) no tiene acceso a ninguna tabla.
-- Se ejecuta como postgres: axiom_app no es miembro de esos roles y no podría SET ROLE hacia ellos.
RESET ROLE;
DO $t$
DECLARE r text; res text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    -- SET LOCAL ROLE va dentro de cada subbloque: el manejador de excepción revierte la
    -- subtransacción completa (incluido el cambio de rol), y el registro del resultado se
    -- hace después, ya de vuelta como postgres, dueño de la tabla temporal.
    -- 42501 = permiso denegado sobre tabla; 42P01/42883 = objeto invisible por falta de
    -- USAGE en public (cierre del Data API, migración 004). Ambos cuentan como denegado.
    BEGIN
      EXECUTE format('SET LOCAL ROLE %I', r);
      PERFORM count(*) FROM projects;
      res := 'ALLOWED';
    EXCEPTION WHEN OTHERS THEN
      res := CASE WHEN SQLSTATE IN ('42501','42P01','42883') THEN 'denied' ELSE 'error ' || SQLSTATE END;
    END;
    INSERT INTO rls_results (test, expected, actual) VALUES (format('%s: SELECT projects', r), 'denied', res);
    BEGIN
      EXECUTE format('SET LOCAL ROLE %I', r);
      PERFORM auth_lookup_user_by_email('rls-a@test.local');
      res := 'ALLOWED';
    EXCEPTION WHEN OTHERS THEN
      res := CASE WHEN SQLSTATE IN ('42501','42P01','42883') THEN 'denied' ELSE 'error ' || SQLSTATE END;
    END;
    INSERT INTO rls_results (test, expected, actual) VALUES (format('%s: EXECUTE auth_lookup_user_by_email', r), 'denied', res);
  END LOOP;
END $t$;

SELECT n, test, expected, actual, CASE WHEN expected = actual THEN 'PASS' ELSE 'FAIL' END AS result
FROM rls_results ORDER BY n;

ROLLBACK;
