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

-- Evolución compatible del esquema del motor: conserva content_ref legado y
-- añade contenido durable y snapshots necesarios para recuperar tareas.
ALTER TABLE engine_tasks ADD COLUMN IF NOT EXISTS domain TEXT;
ALTER TABLE engine_tasks ADD COLUMN IF NOT EXISTS capability_plan JSONB;
ALTER TABLE engine_tasks ADD COLUMN IF NOT EXISTS verification JSONB;
ALTER TABLE engine_tasks ADD COLUMN IF NOT EXISTS execution JSONB;
ALTER TABLE engine_tasks NO FORCE ROW LEVEL SECURITY;
UPDATE engine_tasks SET domain = target WHERE domain IS NULL;
ALTER TABLE engine_tasks ALTER COLUMN domain SET NOT NULL;
ALTER TABLE engine_tasks DROP CONSTRAINT IF EXISTS engine_tasks_state_check;
ALTER TABLE engine_tasks ADD CONSTRAINT engine_tasks_state_check
  CHECK (state IN ('planned','generating','generated','validating','preflight_passed','running','execution_passed','execution_failed','needs_changes','ready','awaiting_approval','approved','deploying','deployed','failed','cancelled'));
ALTER TABLE generated_artifacts ADD COLUMN IF NOT EXISTS content TEXT NOT NULL DEFAULT '';
ALTER TABLE generated_artifacts ALTER COLUMN content_ref DROP NOT NULL;
ALTER TABLE engine_tasks FORCE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_engine_tasks_org_owner ON engine_tasks(org_id, created_by, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_org_id_id ON projects(org_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_engine_tasks_org_id_id ON engine_tasks(org_id, id);
ALTER TABLE engine_tasks DROP CONSTRAINT IF EXISTS engine_tasks_org_project_fk;
ALTER TABLE engine_tasks ADD CONSTRAINT engine_tasks_org_project_fk
  FOREIGN KEY (org_id, project_id) REFERENCES projects(org_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE engine_task_events DROP CONSTRAINT IF EXISTS engine_events_org_task_fk;
ALTER TABLE engine_task_events ADD CONSTRAINT engine_events_org_task_fk
  FOREIGN KEY (org_id, task_id) REFERENCES engine_tasks(org_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE generated_artifacts DROP CONSTRAINT IF EXISTS generated_artifacts_org_task_fk;
ALTER TABLE generated_artifacts ADD CONSTRAINT generated_artifacts_org_task_fk
  FOREIGN KEY (org_id, task_id) REFERENCES engine_tasks(org_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE generated_artifacts DROP CONSTRAINT IF EXISTS generated_artifacts_safe_path_check;
ALTER TABLE generated_artifacts ADD CONSTRAINT generated_artifacts_safe_path_check
  CHECK (file_path ~ '^[A-Za-z0-9._/-]+$' AND file_path !~ '(^/|/$|//|(^|/)\.\.?(/|$))' AND position(chr(92) in file_path) = 0) NOT VALID;
