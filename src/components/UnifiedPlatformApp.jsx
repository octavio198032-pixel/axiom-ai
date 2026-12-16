// src/components/UnifiedPlatformApp.jsx
import React, { useState } from 'react';
import { AIUsagePanel } from './AIUsagePanel.jsx';

const DICT = {
  es: {
    brand: 'AXIOM AI • Plataforma de Ingeniería Verificada',
    loginTitle: 'Iniciar Sesión',
    registerTitle: 'Crear Cuenta en Organización',
    email: 'Correo electrónico',
    name: 'Nombre completo',
    password: 'Contraseña',
    enterBtn: 'Acceder al Espacio',
    createBtn: 'Registrar y Entrar',
    nav: {
      workspace: '1. Grafo AST y Código',
      security: '2. Compuerta SAST',
      branches: '3. Sandbox y Rollback',
      team: '4. Equipo y RBAC',
      credits: '5. Créditos y Garantía $0',
      usage: '6. Consumo AI en tiempo real',
      rls: '7. Políticas RLS',
      deploy: '8. PR y Producción',
    },
    analyzeBtn: 'Auditar Código y Generar Grafo AST',
    approveBtn: 'Aprobar y Crear Snapshot en Sandbox',
    rollbackBtn: 'Rollback Instantáneo ($0 Garantía)',
    addMemberBtn: 'Agregar Participante',
    promoteBtn: 'Autorizar Merge a main (Producción)',
    rlsActive: 'FORCE RLS ACTIVO',
  },
  en: {
    brand: 'AXIOM AI • Verified Engineering Platform',
    loginTitle: 'Sign In',
    registerTitle: 'Create Organization Account',
    email: 'Email address',
    name: 'Full name',
    password: 'Password',
    enterBtn: 'Access Workspace',
    createBtn: 'Register & Enter',
    nav: {
      workspace: '1. AST Graph & Code',
      security: '2. SAST Security Gate',
      branches: '3. Sandbox & Rollback',
      team: '4. Team & RBAC',
      credits: '5. Credits & $0 Guarantee',
      usage: '6. Real-time AI Usage',
      rls: '7. RLS Policies',
      deploy: '8. PR & Production',
    },
    analyzeBtn: 'Audit Code & Build AST Graph',
    approveBtn: 'Approve & Create Sandbox Snapshot',
    rollbackBtn: 'Instant Rollback ($0 Guarantee)',
    addMemberBtn: 'Add Participant',
    promoteBtn: 'Authorize Merge to main (Production)',
    rlsActive: 'FORCE RLS ACTIVE',
  },
};

export function UnifiedPlatformApp({ apiBaseUrl = 'http://localhost:3000' }) {
  const [lang, setLang] = useState('es');
  const [authMode, setAuthMode] = useState('login');
  const [session, setSession] = useState(null);
  const [activeTab, setActiveTab] = useState('workspace');

  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState(null);

  const [sourceCode, setSourceCode] = useState(
    `import { db } from './db.mjs';\nexport async function getOrders(orgId) {\n  return db.query('SELECT * FROM orders WHERE org_id = $1', [orgId]);\n}`
  );
  const [workspaceData, setWorkspaceData] = useState(null);
  const [members, setMembers] = useState([]);
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newMemberRole, setNewMemberRole] = useState('developer');
  const [prState, setPrState] = useState(null);

  const t = DICT[lang];

  const styles = {
    shell: {
      minHeight: '100vh',
      background: '#0F172A',
      color: '#F8FAFC',
      fontFamily: 'Inter, system-ui, sans-serif',
      padding: 20,
    },
    card: {
      background: '#1E293B',
      border: '1px solid #334155',
      borderRadius: 10,
      padding: 18,
      marginBottom: 16,
    },
    cyanBtn: {
      background: '#06B6D4',
      color: '#0F172A',
      border: 'none',
      borderRadius: 6,
      padding: '8px 14px',
      fontWeight: 600,
      cursor: 'pointer',
    },
    emeraldBtn: {
      background: '#10B981',
      color: '#0F172A',
      border: 'none',
      borderRadius: 6,
      padding: '8px 14px',
      fontWeight: 600,
      cursor: 'pointer',
    },
    input: {
      background: '#0F172A',
      color: '#F8FAFC',
      border: '1px solid #475569',
      borderRadius: 6,
      padding: '8px 10px',
    },
  };

  async function handleAuth(e) {
    e.preventDefault();
    setErrorMsg(null);
    const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
    const res = await fetch(`${apiBaseUrl}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-lang': lang },
      body: JSON.stringify({ email, displayName, password, lang }),
    });
    const data = await res.json();
    if (!res.ok) return setErrorMsg(data.error);
    setSession(data);
  }

  async function handleAnalyzeCode() {
    const res = await fetch(`${apiBaseUrl}/api/workspace/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.token}`,
        'x-lang': lang,
      },
      body: JSON.stringify({
        files: [{ path: 'src/orders/service.mjs', content: sourceCode }],
        lang,
      }),
    });
    const data = await res.json();
    if (res.ok) setWorkspaceData(data);
  }

  async function handleApproveProposal() {
    if (!workspaceData?.proposal?.id) return;
    const res = await fetch(`${apiBaseUrl}/api/proposals/${workspaceData.proposal.id}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.token}`,
        'x-lang': lang,
      },
      body: JSON.stringify({ lang }),
    });
    const data = await res.json();
    if (res.ok) {
      setPrState(data.prPreview);
      setActiveTab('deploy');
    } else {
      setErrorMsg(data.error);
    }
  }

  async function handleAddMember(e) {
    e.preventDefault();
    const projectId = workspaceData?.projectId ?? 'default-project';
    const res = await fetch(`${apiBaseUrl}/api/projects/${projectId}/members`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.token}`,
        'x-lang': lang,
      },
      body: JSON.stringify({ email: newMemberEmail, role: newMemberRole, lang }),
    });
    const data = await res.json();
    if (res.ok && data.participant) {
      setMembers((prev) => [...prev, data.participant]);
      setNewMemberEmail('');
    } else {
      setErrorMsg(data.error);
    }
  }

  if (!session) {
    return (
      <div style={styles.shell}>
        <div style={{ maxWidth: 460, margin: '48px auto', ...styles.card }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
            <strong style={{ color: '#06B6D4' }}>{t.brand}</strong>
            <select value={lang} onChange={(e) => setLang(e.target.value)} style={styles.input}>
              <option value="es">ES</option>
              <option value="en">EN</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            <button type="button" onClick={() => setAuthMode('login')} style={styles.cyanBtn}>
              {t.loginTitle}
            </button>
            <button type="button" onClick={() => setAuthMode('register')} style={styles.emeraldBtn}>
              {t.registerTitle}
            </button>
          </div>
          {errorMsg && <p style={{ color: '#F87171', fontSize: 13 }}>{errorMsg}</p>}
          <form onSubmit={handleAuth} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {authMode === 'register' && (
              <input type="text" placeholder={t.name} value={displayName} onChange={(e) => setDisplayName(e.target.value)} style={styles.input} required />
            )}
            <input type="email" placeholder={t.email} value={email} onChange={(e) => setEmail(e.target.value)} style={styles.input} required />
            <input type="password" placeholder={t.password} value={password} onChange={(e) => setPassword(e.target.value)} style={styles.input} required />
            <button type="submit" style={styles.cyanBtn}>
              {authMode === 'login' ? t.enterBtn : t.createBtn}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.shell}>
      <header style={{ ...styles.card, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <strong style={{ color: '#06B6D4' }}>{t.brand}</strong>
          <div style={{ fontSize: 12, color: '#94A3B8' }}>
            Org: {session.user.orgId} • {session.user.email} ({session.user.orgRole})
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ background: '#064E3B', color: '#10B981', padding: '4px 8px', borderRadius: 6, fontSize: 12 }}>
            ● {t.rlsActive}
          </span>
          <select value={lang} onChange={(e) => setLang(e.target.value)} style={styles.input}>
            <option value="es">ES</option>
            <option value="en">EN</option>
          </select>
          <button type="button" onClick={() => setSession(null)} style={styles.input}>
            {lang === 'en' ? 'Sign out' : 'Salir'}
          </button>
        </div>
      </header>

      <nav style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        {Object.entries(t.nav).map(([key, label]) => (
          <button key={key} type="button" onClick={() => setActiveTab(key)} style={activeTab === key ? styles.cyanBtn : styles.input}>
            {label}
          </button>
        ))}
      </nav>

      {errorMsg && <div style={{ ...styles.card, borderColor: '#EF4444', color: '#FCA5A5' }}>{errorMsg}</div>}

      {activeTab === 'workspace' && (
        <section style={styles.card}>
          <h3>{t.nav.workspace}</h3>
          <textarea rows={6} value={sourceCode} onChange={(e) => setSourceCode(e.target.value)} style={{ ...styles.input, width: '100%', fontFamily: 'JetBrains Mono, monospace', marginBottom: 12 }} />
          <button type="button" onClick={handleAnalyzeCode} style={styles.cyanBtn}>{t.analyzeBtn}</button>
          {workspaceData?.astGraph && (
            <div style={{ marginTop: 16 }}>
              <strong>AST Nodes ({workspaceData.astGraph.nodeCount}):</strong>
              <pre style={{ fontSize: 12, color: '#38BDF8' }}>{JSON.stringify(workspaceData.astGraph.nodes, null, 2)}</pre>
            </div>
          )}
        </section>
      )}

      {activeTab === 'security' && (
        <section style={styles.card}>
          <h3>{t.nav.security}</h3>
          {workspaceData?.proposal ? (
            <>
              <p>{workspaceData.proposal.plainExplanation}</p>
              <button type="button" onClick={handleApproveProposal} style={styles.emeraldBtn}>{t.approveBtn}</button>
            </>
          ) : (
            <p style={{ color: '#94A3B8' }}>{lang === 'en' ? 'Run an AST & SAST audit first.' : 'Ejecuta primero una auditoría AST y SAST.'}</p>
          )}
        </section>
      )}

      {activeTab === 'branches' && (
        <section style={styles.card}>
          <h3>{t.nav.branches}</h3>
          <ul>
            {(workspaceData?.snapshots ?? []).map((s) => (
              <li key={s.id}>[{s.status}] <strong>{s.branchName}</strong> — {s.versionLabel}: {s.commitMessage}</li>
            ))}
          </ul>
          <button type="button" style={styles.cyanBtn}>{t.rollbackBtn}</button>
        </section>
      )}

      {activeTab === 'team' && (
        <section style={styles.card}>
          <h3>{t.nav.team}</h3>
          <form onSubmit={handleAddMember} style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <input type="email" placeholder={t.email} value={newMemberEmail} onChange={(e) => setNewMemberEmail(e.target.value)} style={styles.input} required />
            <select value={newMemberRole} onChange={(e) => setNewMemberRole(e.target.value)} style={styles.input}>
              <option value="developer">Developer</option>
              <option value="reviewer">Reviewer</option>
              <option value="viewer">Viewer</option>
            </select>
            <button type="submit" style={styles.emeraldBtn}>{t.addMemberBtn}</button>
          </form>
          <ul>
            {members.map((m) => (
              <li key={m.email}>{m.displayName} ({m.email}) — <strong>{m.role}</strong></li>
            ))}
          </ul>
        </section>
      )}

      {activeTab === 'credits' && (
        <section style={styles.card}>
          <h3>{t.nav.credits}</h3>
          <pre style={{ fontSize: 13 }}>{JSON.stringify(workspaceData?.credits ?? { dailyLimitUsd: 25, totalSpentUsd: 0, waivedRegressionsCount: 0 }, null, 2)}</pre>
        </section>
      )}

      {activeTab === 'usage' && (
        <AIUsagePanel apiBaseUrl={apiBaseUrl} session={session} lang={lang} styles={styles} />
      )}

      {activeTab === 'rls' && (
        <section style={styles.card}>
          <h3>{t.nav.rls}</h3>
          <pre style={{ fontSize: 12, color: '#34D399' }}>
            {`ALTER TABLE projects ENABLE ROW LEVEL SECURITY;\nALTER TABLE projects FORCE ROW LEVEL SECURITY;\nCREATE POLICY p_projects_isolation ON projects USING (org_id = auth_current_org_id());`}
          </pre>
        </section>
      )}

      {activeTab === 'deploy' && (
        <section style={styles.card}>
          <h3>{t.nav.deploy}</h3>
          <pre style={{ fontSize: 13 }}>{JSON.stringify(prState ?? { status: 'awaiting_approved_proposal' }, null, 2)}</pre>
          <button type="button" style={styles.emeraldBtn}>{t.promoteBtn}</button>
        </section>
      )}
    </div>
  );
}
