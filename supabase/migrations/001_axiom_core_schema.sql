-- db/schema.sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION auth_current_org_id() RETURNS UUID AS $$
  SELECT NULLIF(current_setting('app.current_org_id', true), '')::UUID;
$$ LANGUAGE SQL STABLE;

-- 1. Organizaciones y Usuarios
CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  daily_credit_limit_usd NUMERIC(10, 4) NOT NULL DEFAULT 25.0000,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  preferred_lang TEXT NOT NULL DEFAULT 'es' CHECK (preferred_lang IN ('es', 'en')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS org_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_role TEXT NOT NULL CHECK (org_role IN ('owner', 'admin', 'developer', 'reviewer', 'viewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, user_id)
);

-- 2. Proyectos y Participantes
CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  active_branch TEXT NOT NULL DEFAULT 'main',
  repo_url TEXT,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Lookup de autenticación: el rol de aplicación no necesita SELECT directo sobre users.
-- La función devuelve solo la identidad y la membresía solicitada por email.
CREATE OR REPLACE FUNCTION auth_lookup_user_by_email(p_email TEXT)
RETURNS TABLE (
  id UUID,
  email TEXT,
  display_name TEXT,
  password_hash TEXT,
  preferred_lang TEXT,
  org_id UUID,
  org_role TEXT
)
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT u.id, u.email, u.display_name, u.password_hash, u.preferred_lang,
         m.org_id, m.org_role
    FROM users u
    JOIN org_members m ON m.user_id = u.id
   WHERE lower(u.email) = lower(p_email)
   ORDER BY m.created_at ASC
$$;

CREATE TABLE IF NOT EXISTS project_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  participant_role TEXT NOT NULL CHECK (participant_role IN ('developer', 'reviewer', 'viewer')),
  added_by_user_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, user_id)
);

-- 3. Árbol de Snapshots y Branching (Git-Style Sandbox)
CREATE TABLE IF NOT EXISTS sandbox_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  parent_snapshot_id UUID REFERENCES sandbox_snapshots(id),
  branch_name TEXT NOT NULL DEFAULT 'main',
  version_label TEXT NOT NULL,
  commit_message TEXT NOT NULL,
  storage_ref TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'healthy' CHECK (status IN ('healthy', 'broken', 'reverted')),
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Propuestas de IA y Compuertas de Seguridad
CREATE TABLE IF NOT EXISTS ai_proposals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  snapshot_id UUID REFERENCES sandbox_snapshots(id),
  risk_level TEXT NOT NULL CHECK (risk_level IN ('low', 'medium', 'high')),
  plain_explanation TEXT NOT NULL,
  diff_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  sast_passed BOOLEAN NOT NULL DEFAULT false,
  rls_passed BOOLEAN NOT NULL DEFAULT false,
  smoke_passed BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'reverted_guardrail')),
  estimated_cost_usd NUMERIC(10, 4) NOT NULL DEFAULT 0.0000,
  approved_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Libro Mayor de Créditos (Token Budgeting & Garantía $0)
CREATE TABLE IF NOT EXISTS credit_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  proposal_id UUID REFERENCES ai_proposals(id),
  feature_name TEXT NOT NULL,
  model_name TEXT NOT NULL,
  tokens_used INTEGER NOT NULL DEFAULT 0,
  cost_usd NUMERIC(10, 4) NOT NULL DEFAULT 0.0000,
  is_regression_waiver BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Registro de Auditoría Inmutable
CREATE TABLE IF NOT EXISTS immutable_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL,
  actor_user_id UUID,
  action TEXT NOT NULL,
  target_id TEXT,
  payload_sha256 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Índices compuestos para aislamiento multitenant de alto rendimiento
CREATE INDEX IF NOT EXISTS idx_org_members_lookup ON org_members(org_id, user_id, org_role);
CREATE INDEX IF NOT EXISTS idx_org_members_user_org ON org_members(user_id, org_role);
CREATE INDEX IF NOT EXISTS idx_projects_org ON projects(org_id);
CREATE INDEX IF NOT EXISTS idx_project_participants_lookup ON project_participants(project_id, user_id, participant_role);
CREATE INDEX IF NOT EXISTS idx_snapshots_project ON sandbox_snapshots(org_id, project_id, branch_name);
CREATE INDEX IF NOT EXISTS idx_proposals_project ON ai_proposals(org_id, project_id, status);
CREATE INDEX IF NOT EXISTS idx_ledger_org_date ON credit_ledger(org_id, created_at);

-- Activación forzada de Row-Level Security (RLS)
ALTER TABLE org_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE org_members FORCE ROW LEVEL SECURITY;

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects FORCE ROW LEVEL SECURITY;

ALTER TABLE project_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_participants FORCE ROW LEVEL SECURITY;

ALTER TABLE sandbox_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE sandbox_snapshots FORCE ROW LEVEL SECURITY;

ALTER TABLE ai_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_proposals FORCE ROW LEVEL SECURITY;

ALTER TABLE credit_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_ledger FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_org_members_isolation ON org_members;
CREATE POLICY p_org_members_isolation ON org_members
  USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());

DROP POLICY IF EXISTS p_projects_isolation ON projects;
CREATE POLICY p_projects_isolation ON projects
  USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());

DROP POLICY IF EXISTS p_participants_isolation ON project_participants;
CREATE POLICY p_participants_isolation ON project_participants
  USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());

DROP POLICY IF EXISTS p_snapshots_isolation ON sandbox_snapshots;
CREATE POLICY p_snapshots_isolation ON sandbox_snapshots
  USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());

DROP POLICY IF EXISTS p_proposals_isolation ON ai_proposals;
CREATE POLICY p_proposals_isolation ON ai_proposals
  USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());

DROP POLICY IF EXISTS p_ledger_isolation ON credit_ledger;
CREATE POLICY p_ledger_isolation ON credit_ledger
  USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());


-- 7. Auditoría: el historial también queda aislado por organización.
ALTER TABLE immutable_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE immutable_audit_logs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_audit_org_isolation ON immutable_audit_logs;
CREATE POLICY p_audit_org_isolation ON immutable_audit_logs
  USING (org_id = auth_current_org_id())
  WITH CHECK (org_id = auth_current_org_id());

-- Evita que las referencias de participantes crucen organizaciones.
CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_org_id_id ON projects(org_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_id_email ON users(id, email);


-- 8. Operaciones AI persistentes
CREATE TABLE IF NOT EXISTS ai_operations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operation_id UUID NOT NULL UNIQUE,
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  task TEXT NOT NULL DEFAULT 'general',
  action TEXT,
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'completed', 'failed', 'cancelled')),
  provider TEXT,
  model TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  estimated_cost_usd NUMERIC(14, 6) NOT NULL DEFAULT 0 CHECK (estimated_cost_usd >= 0),
  fallback_used BOOLEAN NOT NULL DEFAULT false,
  routing JSONB NOT NULL DEFAULT '{}'::jsonb,
  request_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  response_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  result_text TEXT,
  error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status <> 'completed' OR completed_at IS NOT NULL)
);

-- 9. Presupuesto por organización
CREATE TABLE IF NOT EXISTS budgets (
  org_id UUID PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  monthly_budget_usd NUMERIC(14, 6) NOT NULL DEFAULT 250 CHECK (monthly_budget_usd >= 0),
  daily_budget_usd NUMERIC(14, 6) NOT NULL DEFAULT 15 CHECK (daily_budget_usd >= 0),
  max_operation_cost_usd NUMERIC(14, 6) NOT NULL DEFAULT 1 CHECK (max_operation_cost_usd >= 0),
  require_approval_above_usd NUMERIC(14, 6) NOT NULL DEFAULT 0.5 CHECK (require_approval_above_usd >= 0),
  allowed_providers JSONB NOT NULL DEFAULT '["openai", "anthropic", "google"]'::jsonb,
  blocked_models JSONB NOT NULL DEFAULT '[]'::jsonb,
  alert_thresholds JSONB NOT NULL DEFAULT '[50, 80, 100]'::jsonb,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(allowed_providers) = 'array'),
  CHECK (jsonb_typeof(blocked_models) = 'array'),
  CHECK (jsonb_typeof(alert_thresholds) = 'array')
);

-- 10. Notificaciones
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  operation_id UUID REFERENCES ai_operations(operation_id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'success', 'warning', 'error', 'critical')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  read BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (read = false OR read_at IS NOT NULL)
);

-- 11. Workflows multiagente
CREATE TABLE IF NOT EXISTS workflows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  goal TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'automatic'
    CHECK (mode IN ('automatic', 'supervised', 'manual')),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'planned', 'executing', 'validating', 'repairing', 'revalidating', 'ready_for_approval', 'delivered', 'completed', 'blocked', 'needs_review', 'stopped')),
  repair_attempts INTEGER NOT NULL DEFAULT 0 CHECK (repair_attempts >= 0),
  validation_rounds INTEGER NOT NULL DEFAULT 0 CHECK (validation_rounds >= 0),
  cost_usd NUMERIC(14, 6) NOT NULL DEFAULT 0 CHECK (cost_usd >= 0),
  stop_reason TEXT,
  limits JSONB NOT NULL DEFAULT '{"maxRepairAttempts":3,"maxValidationRounds":5,"maxWorkflowCostUsd":10,"maxDurationMinutes":30,"maxParallelAgents":4}'::jsonb,
  tasks JSONB NOT NULL DEFAULT '[]'::jsonb,
  state_machine JSONB NOT NULL DEFAULT '{}'::jsonb,
  audit JSONB NOT NULL DEFAULT '[]'::jsonb,
  findings JSONB NOT NULL DEFAULT '[]'::jsonb,
  artifacts JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_validation JSONB,
  contract_validation JSONB,
  approved_actions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(limits) = 'object'),
  CHECK (jsonb_typeof(tasks) = 'array'),
  CHECK (jsonb_typeof(audit) = 'array'),
  CHECK (jsonb_typeof(findings) = 'array'),
  CHECK (jsonb_typeof(artifacts) = 'array'),
  CHECK (jsonb_typeof(approved_actions) = 'array')
);

CREATE INDEX IF NOT EXISTS idx_ai_operations_org_created ON ai_operations(org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_operations_org_status ON ai_operations(org_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_budgets_updated ON budgets(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_org_created ON notifications(org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications(org_id, created_at DESC) WHERE read = false;
CREATE INDEX IF NOT EXISTS idx_workflows_org_status ON workflows(org_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_workflows_tasks_gin ON workflows USING GIN (tasks);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ai_operations_updated_at ON ai_operations;
CREATE TRIGGER trg_ai_operations_updated_at BEFORE UPDATE ON ai_operations FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_budgets_updated_at ON budgets;
CREATE TRIGGER trg_budgets_updated_at BEFORE UPDATE ON budgets FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_workflows_updated_at ON workflows;
CREATE TRIGGER trg_workflows_updated_at BEFORE UPDATE ON workflows FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE ai_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_operations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_ai_operations_org_isolation ON ai_operations;
CREATE POLICY p_ai_operations_org_isolation ON ai_operations
  USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());

ALTER TABLE budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE budgets FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_budgets_org_isolation ON budgets;
CREATE POLICY p_budgets_org_isolation ON budgets
  USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_notifications_org_isolation ON notifications;
CREATE POLICY p_notifications_org_isolation ON notifications
  USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());

ALTER TABLE workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflows FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_workflows_org_isolation ON workflows;
CREATE POLICY p_workflows_org_isolation ON workflows
  USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());

-- 12. AXIOM Engine fase 1: tareas, eventos y artefactos (aditivo/idempotente)
CREATE TABLE IF NOT EXISTS engine_tasks (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES users(id),
  target TEXT NOT NULL CHECK (target IN ('web','mobile','desktop','api','commerce','booking','saas')),
  prompt TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('planned','generating','generated','validating','needs_changes','ready','awaiting_approval','approved','deploying','deployed','failed','cancelled')),
  skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  approvals_required JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS engine_task_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES engine_tasks(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS generated_artifacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES engine_tasks(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  content_ref TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(task_id, file_path)
);
CREATE INDEX IF NOT EXISTS idx_engine_tasks_org_state ON engine_tasks(org_id, state, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_engine_events_task ON engine_task_events(org_id, task_id, created_at);
ALTER TABLE engine_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE engine_tasks FORCE ROW LEVEL SECURITY;
ALTER TABLE engine_task_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE engine_task_events FORCE ROW LEVEL SECURITY;
ALTER TABLE generated_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE generated_artifacts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_engine_tasks_isolation ON engine_tasks;
CREATE POLICY p_engine_tasks_isolation ON engine_tasks USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());
DROP POLICY IF EXISTS p_engine_events_isolation ON engine_task_events;
CREATE POLICY p_engine_events_isolation ON engine_task_events USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());
DROP POLICY IF EXISTS p_generated_artifacts_isolation ON generated_artifacts;
CREATE POLICY p_generated_artifacts_isolation ON generated_artifacts USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());

-- 13. Aislamiento explícito para identidades y organizaciones.
-- El flujo de registro usa app.bootstrap=true únicamente dentro de su transacción.
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_organizations_isolation ON organizations;
CREATE POLICY p_organizations_isolation ON organizations
  USING (id = (SELECT auth_current_org_id()) OR (SELECT current_setting('app.bootstrap', true)) = 'true')
  WITH CHECK (id = (SELECT auth_current_org_id()) OR (SELECT current_setting('app.bootstrap', true)) = 'true');
DROP POLICY IF EXISTS p_users_isolation ON users;
CREATE POLICY p_users_isolation ON users
  USING ((SELECT current_setting('app.bootstrap', true)) = 'true' OR EXISTS (
    SELECT 1 FROM org_members m WHERE m.org_id = (SELECT auth_current_org_id()) AND m.user_id = users.id
  ))
  WITH CHECK ((SELECT current_setting('app.bootstrap', true)) = 'true' OR EXISTS (
    SELECT 1 FROM org_members m WHERE m.org_id = (SELECT auth_current_org_id()) AND m.user_id = users.id
  ));

-- Alinea la máquina SQL con los estados que ya usa TaskEngine.
ALTER TABLE engine_tasks DROP CONSTRAINT IF EXISTS engine_tasks_state_check;
ALTER TABLE engine_tasks ADD CONSTRAINT engine_tasks_state_check CHECK (state IN (
  'planned','generating','generated','validating','preflight_passed','needs_changes',
  'ready','awaiting_approval','approved','running','execution_passed','execution_failed',
  'deploying','deployed','failed','cancelled'
));

-- 14. Reserva atómica de presupuesto y Outbox durable.
CREATE TABLE IF NOT EXISTS budget_reservations (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  operation_id UUID NOT NULL,
  amount_usd NUMERIC(14,6) NOT NULL CHECK (amount_usd > 0),
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','consumed','released','expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, operation_id)
);
CREATE INDEX IF NOT EXISTS idx_budget_reservations_active ON budget_reservations(org_id, status, expires_at);
ALTER TABLE budget_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE budget_reservations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_budget_reservations_isolation ON budget_reservations;
CREATE POLICY p_budget_reservations_isolation ON budget_reservations
  USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());

CREATE TABLE IF NOT EXISTS event_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  aggregate_type TEXT NOT NULL,
  aggregate_id UUID NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','published','failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ,
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_event_outbox_pending ON event_outbox(status, available_at, created_at);
ALTER TABLE event_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_outbox FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_event_outbox_isolation ON event_outbox;
CREATE POLICY p_event_outbox_isolation ON event_outbox
  USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());

CREATE TABLE IF NOT EXISTS workflow_locks (
  workflow_id UUID PRIMARY KEY REFERENCES workflows(id) ON DELETE CASCADE,
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  lease_until TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE workflow_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflow_locks FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_workflow_locks_isolation ON workflow_locks;
CREATE POLICY p_workflow_locks_isolation ON workflow_locks
  USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());

CREATE OR REPLACE FUNCTION reserve_budget(p_org_id UUID, p_reservation_id UUID, p_operation_id UUID, p_amount NUMERIC, p_ttl_seconds INTEGER DEFAULT 900)
RETURNS BOOLEAN LANGUAGE plpgsql AS $$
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

-- 15. Versionado y payload durable para repositorios de la Etapa 2.
ALTER TABLE engine_tasks ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE engine_tasks ADD COLUMN IF NOT EXISTS payload JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE engine_tasks DROP CONSTRAINT IF EXISTS engine_tasks_revision_positive;
ALTER TABLE engine_tasks ADD CONSTRAINT engine_tasks_revision_positive CHECK (revision > 0);
ALTER TABLE ai_proposals ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE ai_proposals ADD COLUMN IF NOT EXISTS base_hashes JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE sandbox_snapshots ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS active_run_id UUID;
ALTER TABLE workflows ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ;
ALTER TABLE workflows DROP CONSTRAINT IF EXISTS workflows_version_positive;
ALTER TABLE workflows ADD CONSTRAINT workflows_version_positive CHECK (version > 0);
CREATE INDEX IF NOT EXISTS idx_engine_tasks_org_revision ON engine_tasks(org_id, id, revision);
CREATE INDEX IF NOT EXISTS idx_workflows_active_lease ON workflows(org_id, lease_expires_at);


-- 16. Propuestas de reparación AI durables y aprobaciones auditables.
CREATE TABLE IF NOT EXISTS engine_repair_proposals (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES engine_tasks(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES users(id),
  approved_by UUID REFERENCES users(id),
  proposal JSONB NOT NULL DEFAULT '{}'::jsonb,
  base_hashes JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'applied', 'rejected', 'expired')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ,
  applied_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_engine_repairs_org_task ON engine_repair_proposals(org_id, task_id, status);
ALTER TABLE engine_repair_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE engine_repair_proposals FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_engine_repairs_isolation ON engine_repair_proposals;
CREATE POLICY p_engine_repairs_isolation ON engine_repair_proposals
  USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());

-- Contexto de usuario para el login y auditoría append-only.
CREATE OR REPLACE FUNCTION auth_current_user_id() RETURNS UUID AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::UUID;
$$ LANGUAGE SQL STABLE;
DROP POLICY IF EXISTS p_org_members_self_login ON org_members;
CREATE POLICY p_org_members_self_login ON org_members FOR SELECT
  USING (user_id = auth_current_user_id());
CREATE OR REPLACE FUNCTION prevent_immutable_audit_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'immutable_audit_logs es de solo inserción';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_audit_no_update ON immutable_audit_logs;
CREATE TRIGGER trg_audit_no_update BEFORE UPDATE OR DELETE ON immutable_audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_audit_mutation();
DROP TRIGGER IF EXISTS trg_audit_no_truncate ON immutable_audit_logs;
CREATE TRIGGER trg_audit_no_truncate BEFORE TRUNCATE ON immutable_audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION prevent_immutable_audit_mutation();

-- Sesiones revocadas (logout / revocación): denylist de tokens por jti.
CREATE TABLE IF NOT EXISTS revoked_sessions (
  jti TEXT PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_revoked_sessions_exp ON revoked_sessions(expires_at);
ALTER TABLE revoked_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE revoked_sessions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_revoked_sessions_isolation ON revoked_sessions;
CREATE POLICY p_revoked_sessions_isolation ON revoked_sessions
  USING (org_id = auth_current_org_id()) WITH CHECK (org_id = auth_current_org_id());
