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
