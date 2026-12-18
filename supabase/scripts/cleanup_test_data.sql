-- supabase/scripts/cleanup_test_data.sql
-- Vacía el proyecto Supabase de DESARROLLO tras ejecutar los tests de integración.
-- Los tests crean organizaciones, usuarios y proyectos con correos @test.local; en CI se
-- usan bases efímeras y no hacen limpieza. Ejecutar SOLO en axiom-ai-dev con el rol migrador.
--
--   psql "$SUPABASE_MIGRATOR_URL" -v ON_ERROR_STOP=1 -f supabase/scripts/cleanup_test_data.sql

BEGIN;

-- immutable_audit_logs bloquea UPDATE/DELETE/TRUNCATE incluso para postgres (por diseño).
-- Se desactiva su trigger únicamente dentro de esta transacción; si algo falla, se revierte.
ALTER TABLE immutable_audit_logs DISABLE TRIGGER USER;

TRUNCATE TABLE
  ai_operations, ai_proposals, budget_reservations, budgets, credit_ledger,
  engine_repair_proposals, engine_task_events, engine_tasks, event_outbox,
  generated_artifacts, immutable_audit_logs, notifications, org_members,
  project_participants, projects, revoked_sessions, sandbox_snapshots, users,
  workflow_locks, workflows, organizations
RESTART IDENTITY CASCADE;

ALTER TABLE immutable_audit_logs ENABLE TRIGGER USER;

SELECT (SELECT count(*) FROM organizations) AS orgs,
       (SELECT count(*) FROM users) AS users,
       (SELECT tgenabled FROM pg_trigger WHERE tgrelid = 'immutable_audit_logs'::regclass AND NOT tgisinternal LIMIT 1) AS audit_trigger;

COMMIT;
