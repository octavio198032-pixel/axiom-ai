-- Privilegios del rol de aplicación. Ejecutar como owner/migrador, nunca desde la app.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'axiom_app') THEN
    CREATE ROLE axiom_app NOLOGIN;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO axiom_app;

-- Identidad: no hay SELECT directo sobre users/organizations.
REVOKE ALL ON organizations, users FROM axiom_app;
GRANT INSERT, SELECT, UPDATE ON organizations, users TO axiom_app;
GRANT INSERT, SELECT ON org_members TO axiom_app;
GRANT EXECUTE ON FUNCTION auth_lookup_user_by_email(TEXT) TO axiom_app;
GRANT EXECUTE ON FUNCTION auth_current_org_id() TO axiom_app;

-- Las tablas de negocio siguen protegidas por RLS; el rol solo recibe DML explícito.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  projects, project_participants, sandbox_snapshots, ai_proposals, credit_ledger,
  immutable_audit_logs, ai_operations, budgets, notifications, workflows,
  engine_tasks, engine_task_events, generated_artifacts, budget_reservations,
  event_outbox, workflow_locks, engine_repair_proposals
TO axiom_app;

GRANT EXECUTE ON FUNCTION reserve_budget_lifecycle(UUID, UUID, UUID, NUMERIC, INTEGER, JSONB) TO axiom_app;
GRANT EXECUTE ON FUNCTION consume_budget_reservation(UUID, UUID, UUID, NUMERIC, INTEGER, TEXT, TEXT) TO axiom_app;
GRANT EXECUTE ON FUNCTION release_budget_reservation(UUID, UUID, TEXT) TO axiom_app;
GRANT EXECUTE ON FUNCTION expire_budget_reservations(INTEGER) TO axiom_app;
GRANT EXECUTE ON FUNCTION reconcile_orphaned_ai_operations(INTEGER, INTEGER) TO axiom_app;

-- No se permite alterar políticas ni el esquema desde el rol de aplicación.
REVOKE CREATE ON SCHEMA public FROM axiom_app;
