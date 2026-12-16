import React, { useEffect, useRef, useState } from 'react';
import { AIUsagePanel } from './AIUsagePanel.jsx';
import { AgentWorkflowPanel } from './AgentWorkflowPanel.jsx';

const COPY = {
  es: {
    loginEyebrow: 'AXIOM CONTROL PLANE', loginTitle: 'Tu ingeniería, bajo control.', loginText: 'Un espacio operativo para crear, auditar y gobernar aplicaciones asistidas por IA.', signIn: 'Iniciar sesión', create: 'Crear organización', name: 'Nombre completo', email: 'Correo electrónico', password: 'Contraseña', enter: 'Entrar al workspace', register: 'Crear cuenta y entrar',
    overview: 'Resumen', workspace: 'Workspace', aiCenter: 'Centro AI', agentCenter: 'Agentes', team: 'Equipo', policies: 'Políticas', deployment: 'Despliegues', settings: 'Configuración', admin: 'Administración', user: 'Usuario', signOut: 'Cerrar sesión', live: 'Sistema operativo', org: 'Organización',
    welcomeAdmin: 'Buenos días, equipo.', welcomeUser: 'Tu workspace está listo.', adminSub: 'Supervisa el rendimiento de la organización y decide dónde invertir cada token.', userSub: 'Continúa desde tu última revisión y mantén cada cambio verificable.', totalTokens: 'Tokens consumidos', estimatedCost: 'Costo estimado', activeRuns: 'Operaciones activas', health: 'Salud del sistema', thisMonth: 'este periodo', open: 'Abrir', runAudit: 'Ejecutar auditoría', newProject: 'Nuevo proyecto', recent: 'Actividad reciente', noActivity: 'Todavía no hay actividad registrada.', members: 'Miembros', addMember: 'Agregar miembro', role: 'Rol', invite: 'Invitar', project: 'Proyecto', status: 'Estado', owner: 'Propietario', administrator: 'Administrador', developer: 'Desarrollador', viewer: 'Observador',
    auditTitle: 'Auditoría de workspace', auditText: 'Pega un archivo o servicio para obtener un grafo de dependencias, hallazgos SAST y una propuesta segura.', auditPlaceholder: 'Pega aquí el código de tu servicio…', inspect: 'Analizar código', uploadCode: 'Subir código', downloadCode: 'Descargar código', downloadReport: 'Descargar reporte', restoreExample: 'Restaurar ejemplo', recentRuns: 'Tus ejecuciones recientes', noRuns: 'Ejecuta tu primera auditoría para verla aquí.',
    governanceTitle: 'Gobernanza y políticas', governanceText: 'Las reglas de AXIOM protegen cambios sensibles antes de que lleguen a producción.', rls: 'Aislamiento organizacional', rlsText: 'RLS y autenticación activa', rollback: 'Rollback protegido', rollbackText: 'Snapshots disponibles', ci: 'CI/CD conectado', ciText: 'Pipeline configurado',
  },
  en: {
    loginEyebrow: 'AXIOM CONTROL PLANE', loginTitle: 'Your engineering, under control.', loginText: 'An operating space to build, audit and govern AI-assisted applications.', signIn: 'Sign in', create: 'Create organization', name: 'Full name', email: 'Email address', password: 'Password', enter: 'Enter workspace', register: 'Create account & enter',
    overview: 'Overview', workspace: 'Workspace', aiCenter: 'AI Center', agentCenter: 'Agents', team: 'Team', policies: 'Policies', deployment: 'Deployments', settings: 'Settings', admin: 'Administration', user: 'User', signOut: 'Sign out', live: 'System operational', org: 'Organization',
    welcomeAdmin: 'Good morning, team.', welcomeUser: 'Your workspace is ready.', adminSub: 'Monitor organization performance and decide where to invest every token.', userSub: 'Continue from your last review and keep every change verifiable.', totalTokens: 'Tokens consumed', estimatedCost: 'Estimated cost', activeRuns: 'Active runs', health: 'System health', thisMonth: 'this period', open: 'Open', runAudit: 'Run audit', newProject: 'New project', recent: 'Recent activity', noActivity: 'No activity recorded yet.', members: 'Members', addMember: 'Add member', role: 'Role', invite: 'Invite', project: 'Project', status: 'Status', owner: 'Owner', administrator: 'Administrator', developer: 'Developer', viewer: 'Viewer',
    auditTitle: 'Workspace audit', auditText: 'Paste a file or service to get a dependency graph, SAST findings and a safe proposal.', auditPlaceholder: 'Paste your service code here…', inspect: 'Analyze code', uploadCode: 'Upload code', downloadCode: 'Download code', downloadReport: 'Download report', restoreExample: 'Restore example', recentRuns: 'Your recent runs', noRuns: 'Run your first audit to see it here.',
    governanceTitle: 'Governance & policies', governanceText: 'AXIOM rules protect sensitive changes before they reach production.', rls: 'Organization isolation', rlsText: 'RLS and authentication active', rollback: 'Protected rollback', rollbackText: 'Snapshots available', ci: 'CI/CD connected', ciText: 'Pipeline configured',
  },
};

function formatNumber(value) { return new Intl.NumberFormat('es-MX').format(Number(value ?? 0)); }
function formatUsd(value) { return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'USD', minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(Number(value ?? 0)); }

const menu = (t, isAdmin) => [
  { id: 'overview', label: t.overview, icon: 'OV' },
  { id: 'workspace', label: t.workspace, icon: 'WS' },
  { id: 'ai', label: t.aiCenter, icon: 'AI' },
  { id: 'agents', label: t.agentCenter || 'Agentes', icon: 'AG' },
  { id: 'projects', label: t.projects || 'Proyectos', icon: 'PR' },
  { id: 'notifications', label: t.notifications || 'Alertas', icon: 'NT' },
  ...(isAdmin ? [{ id: 'team', label: t.team, icon: 'TM' }, { id: 'policies', label: t.policies, icon: 'PL' }, { id: 'budget', label: t.budget || 'Presupuesto', icon: 'BD' }, { id: 'deployment', label: t.deployment, icon: 'DP' }] : []),
  { id: 'settings', label: t.settings, icon: 'ST' },
];

export function UnifiedPlatformApp({ apiBaseUrl = 'http://localhost:3000' }) {
  const [lang, setLang] = useState('es');
  const [authMode, setAuthMode] = useState('login');
  const [session, setSession] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState(null);
  const [sourceCode, setSourceCode] = useState("import { db } from './db.mjs';\n\nexport async function getOrders(orgId) {\n  return db.query('SELECT * FROM orders WHERE org_id = $1', [orgId]);\n}");
  const [workspaceData, setWorkspaceData] = useState(null);
  const [workspaceAi, setWorkspaceAi] = useState(null);
  const [workspaceAiBusy, setWorkspaceAiBusy] = useState(false);
  const [sourceFileName, setSourceFileName] = useState('src/service.mjs');
  const sourceInputRef = useRef(null);
  const [members, setMembers] = useState([]);
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newMemberRole, setNewMemberRole] = useState('developer');
  const t = COPY[lang];
  const isAdmin = ['owner', 'admin'].includes(session?.user?.orgRole);
  const nav = menu(t, isAdmin);

  async function handleAuth(event) {
    event.preventDefault(); setErrorMsg(null);
    const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
    try {
      const response = await fetch(`${apiBaseUrl}${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-lang': lang }, body: JSON.stringify({ email, displayName, password, lang }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setSession(data);
    } catch (error) { setErrorMsg(error.message); }
  }

  async function handleAnalyze() {
    setErrorMsg(null);
    try {
      const response = await fetch(`${apiBaseUrl}/api/workspace/analyze`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}`, 'x-lang': lang }, body: JSON.stringify({ files: [{ path: 'src/service.mjs', content: sourceCode }], lang }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setWorkspaceData(data); setActiveTab('workspace');
    } catch (error) { setErrorMsg(error.message); }
  }

  async function handleUploadCode(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      setSourceCode(await file.text());
      setSourceFileName(file.name);
      setWorkspaceData(null); setWorkspaceAi(null); setErrorMsg(null);
    } catch (error) { setErrorMsg(error.message); }
    event.target.value = '';
  }

  function downloadFile(filename, content, type = 'text/plain') {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url; link.download = filename; link.click(); URL.revokeObjectURL(url);
  }

  function handleDownloadCode() { downloadFile(sourceFileName || 'service.mjs', sourceCode, 'text/javascript'); }

  function handleDownloadReport() {
    if (!workspaceData) return;
    downloadFile('axiom-workspace-report.json', JSON.stringify({ file: sourceFileName, analyzedAt: new Date().toISOString(), analysis: workspaceData }, null, 2), 'application/json');
  }

  function restoreExample() {
    setSourceFileName('src/service.mjs');
    setSourceCode("import { db } from './db.mjs';\n\nexport async function getOrders(orgId) {\n  return db.query('SELECT * FROM orders WHERE org_id = $1', [orgId]);\n}");
    setWorkspaceData(null); setWorkspaceAi(null); setErrorMsg(null);
  }

  async function handleWorkspaceAssist(action) {
    setErrorMsg(null); setWorkspaceAiBusy(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/workspace/assist`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}`, 'x-lang': lang }, body: JSON.stringify({ action, projectId: workspaceData?.projectId ?? 'default-project', files: [{ path: 'src/service.mjs', content: sourceCode }], ast: workspaceData?.astGraph, sast: workspaceData?.sast, proposal: workspaceData?.proposal, lang }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setWorkspaceAi(data);
    } catch (error) { setErrorMsg(error.message); } finally { setWorkspaceAiBusy(false); }
  }

  async function handleAddMember(event) {
    event.preventDefault();
    try {
      const response = await fetch(`${apiBaseUrl}/api/projects/default-project/members`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}`, 'x-lang': lang }, body: JSON.stringify({ email: newMemberEmail, role: newMemberRole, lang }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setMembers((current) => [...current, data.participant]); setNewMemberEmail('');
    } catch (error) { setErrorMsg(error.message); }
  }

  if (!session) return (
    <main className="auth-shell">
      <section className="auth-visual"><div className="brand-mark">AX</div><span className="eyebrow">{t.loginEyebrow}</span><h1>{t.loginTitle}</h1><p>{t.loginText}</p><div className="auth-signal"><span className="signal-dot" /> 99.98% platform availability <span className="signal-line" /></div></section>
      <section className="auth-card"><div className="auth-card-top"><span className="brand-word">AXIOM<span>AI</span></span><select value={lang} onChange={(event) => setLang(event.target.value)}><option value="es">ES</option><option value="en">EN</option></select></div><div className="auth-tabs"><button className={authMode === 'login' ? 'active' : ''} onClick={() => setAuthMode('login')}>{t.signIn}</button><button className={authMode === 'register' ? 'active' : ''} onClick={() => setAuthMode('register')}>{t.create}</button></div>{errorMsg && <div className="alert error">{errorMsg}</div>}<form onSubmit={handleAuth}>{authMode === 'register' && <label>{t.name}<input value={displayName} onChange={(event) => setDisplayName(event.target.value)} required /></label>}<label>{t.email}<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label><label>{t.password}<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label><button className="primary-button" type="submit">{authMode === 'login' ? t.enter : t.register}<span>→</span></button></form><p className="auth-foot">Protected by organization-level authentication and policy gates.</p></section>
    </main>
  );

  const usageStyles = { card: { background: 'transparent', border: 0, padding: 0 }, input: { background: 'var(--panel)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 8, padding: '9px 12px' } };
  const usage = workspaceData?.credits;

  return <div className="app-shell">
    <aside className="sidebar"><div className="sidebar-brand"><div className="mini-mark">AX</div><div><strong>AXIOM</strong><small>AI CONTROL PLANE</small></div></div><div className="org-switch"><span className="org-avatar">{(session.user.orgId || 'OR').slice(0, 2).toUpperCase()}</span><div><small>{t.org}</small><strong>{session.user.orgId}</strong></div><span className="chevron">⌄</span></div><nav className="side-nav"><small className="nav-caption">{isAdmin ? t.admin : t.user}</small>{nav.map((item) => <button key={item.id} className={activeTab === item.id ? 'selected' : ''} onClick={() => setActiveTab(item.id)}><span className="nav-icon">{item.icon}</span>{item.label}</button>)}</nav><div className="sidebar-bottom"><div className="system-status"><span className="signal-dot" /><div><strong>{t.live}</strong><small>API · AI Gateway · DB</small></div></div><div className="profile-row"><span className="profile-avatar">{(session.user.email || 'US').slice(0, 2).toUpperCase()}</span><div><strong>{session.user.email}</strong><small>{session.user.orgRole}</small></div><button onClick={() => setSession(null)} title={t.signOut}>↗</button></div></div></aside>
    <main className="main-area"><header className="topbar"><div className="breadcrumbs"><span>AXIOM</span><b>/</b><strong>{nav.find((item) => item.id === activeTab)?.label || t.overview}</strong></div><div className="top-actions"><span className="live-label"><span className="signal-dot" /> LIVE</span><select value={lang} onChange={(event) => setLang(event.target.value)}><option value="es">ES</option><option value="en">EN</option></select><button className="icon-button">?</button><button className="avatar-button">{(session.user.email || 'US').slice(0, 2).toUpperCase()}</button></div></header><div className="content-area">{errorMsg && <div className="alert error">{errorMsg}<button onClick={() => setErrorMsg(null)}>×</button></div>}
      {activeTab === 'overview' && <Overview t={t} isAdmin={isAdmin} session={session} apiBaseUrl={apiBaseUrl} usageStyles={usageStyles} onOpen={(tab) => setActiveTab(tab)} workspaceData={workspaceData} />}
      {activeTab === 'ai' && <AIUsagePanel apiBaseUrl={apiBaseUrl} session={session} lang={lang} styles={usageStyles} />}
      {activeTab === 'agents' && <AgentWorkflowPanel apiBaseUrl={apiBaseUrl} session={session} lang={lang} />}
      {activeTab === 'workspace' && <section className="view-stack"><PageHeading eyebrow="WORKSPACE / AUDIT" title={t.auditTitle} text={t.auditText} /><div className="workspace-grid"><div className="panel code-panel"><div className="panel-head"><div><span className="panel-kicker">SOURCE INSPECTOR</span><h3>service.mjs</h3></div><span className="status-pill neutral">UNSAVED</span></div><input ref={sourceInputRef} className="visually-hidden" type="file" accept=".js,.jsx,.mjs,.ts,.tsx,.json,.css,.html,.md,.txt" onChange={handleUploadCode} /><div className="code-actions"><button className="ghost-button small" onClick={() => sourceInputRef.current?.click()}>{t.uploadCode}<span>↑</span></button><button className="ghost-button small" onClick={handleDownloadCode}>{t.downloadCode}<span>↓</span></button><button className="ghost-button small" disabled={!workspaceData} onClick={handleDownloadReport}>{t.downloadReport}<span>↗</span></button><button className="text-button small" onClick={restoreExample}>{t.restoreExample}</button></div><textarea value={sourceCode} onChange={(event) => setSourceCode(event.target.value)} placeholder={t.auditPlaceholder} /><div className="panel-foot"><span className="muted">AST · SAST · DEPENDENCIES</span><button className="primary-button small" onClick={handleAnalyze}>{t.inspect}<span>→</span></button></div>{workspaceData?.astGraph && <div className="result-strip"><strong>{workspaceData.astGraph.nodeCount} AST nodes</strong><span>·</span><span>{workspaceData.sast?.findings?.length || 0} findings</span></div>}<div className="workspace-ai"><div className="panel-head"><div><span className="panel-kicker">AI WORKSPACE COPILOT</span><h3>Conecta el Gateway al trabajo real</h3></div><span className="status-pill success">AUTO ROUTING</span></div><p className="muted">Cada acción envía el archivo y el contexto AST/SAST al modelo más adecuado según capacidad, complejidad y política de costo.</p><div className="ai-action-grid"><button className="ghost-button" disabled={workspaceAiBusy} onClick={() => handleWorkspaceAssist('explain_code')}>Explicar código</button><button className="ghost-button" disabled={workspaceAiBusy} onClick={() => handleWorkspaceAssist('review_security')}>Revisar seguridad</button><button className="ghost-button" disabled={workspaceAiBusy} onClick={() => handleWorkspaceAssist('suggest_fix')}>Proponer corrección</button><button className="ghost-button" disabled={workspaceAiBusy} onClick={() => handleWorkspaceAssist('summarize_risk')}>Resumir riesgo</button><button className="ghost-button" disabled={workspaceAiBusy} onClick={() => handleWorkspaceAssist('ask_file')}>Preguntar al archivo</button></div>{workspaceAi && <div className="ai-response"><div className="ai-response-meta"><span>{workspaceAi.routing?.fallbackUsed ? 'Fallback activado' : 'Routing automático'}</span><strong>{workspaceAi.provider} · {workspaceAi.model}</strong><span>{formatNumber((workspaceAi.usage?.inputTokens || 0) + (workspaceAi.usage?.outputTokens || 0))} tokens · {formatUsd(workspaceAi.usage?.estimatedCostUsd)}</span></div><p>{workspaceAi.text}</p></div>}</div></div><div className="panel side-info"><span className="panel-kicker">CONTROL LAYER</span><h3>{t.governanceTitle}</h3><p>{t.governanceText}</p><div className="check-list"><Check label={t.rls} text={t.rlsText} /><Check label={t.rollback} text={t.rollbackText} /><Check label={t.ci} text={t.ciText} /></div></div></div></section>}
      {activeTab === 'team' && <TeamView t={t} members={members} onSubmit={handleAddMember} email={newMemberEmail} setEmail={setNewMemberEmail} role={newMemberRole} setRole={setNewMemberRole} />}
      {activeTab === 'projects' && <ProjectsView t={t} apiBaseUrl={apiBaseUrl} session={session} />}
      {activeTab === 'notifications' && <NotificationsView t={t} apiBaseUrl={apiBaseUrl} session={session} />}
      {activeTab === 'budget' && <BudgetView t={t} apiBaseUrl={apiBaseUrl} session={session} />}
      {activeTab === 'policies' && <PoliciesView t={t} />}
      {activeTab === 'deployment' && <DeploymentView t={t} workspaceData={workspaceData} />}
      {activeTab === 'settings' && <section className="view-stack"><PageHeading eyebrow="SETTINGS" title="Organization settings" text="Control identity, providers and the boundaries of your engineering workspace." /><div className="panel settings-panel"><div className="setting-row"><div><strong>{t.org}</strong><small>{session.user.orgId}</small></div><span className="status-pill success">VERIFIED</span></div><div className="setting-row"><div><strong>AI Model Gateway</strong><small>Claude · GPT · Gemini · automatic routing</small></div><span className="status-pill success">CONNECTED</span></div><div className="setting-row"><div><strong>Session role</strong><small>{session.user.orgRole}</small></div><span className="status-pill neutral">RBAC</span></div></div></section>}
    </div></main>
  </div>;
}

function Overview({ t, isAdmin, session, apiBaseUrl, onOpen }) {
  const [data, setData] = useState({ usage: null, projects: [], notifications: [], onboarding: null });
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const headers = { Authorization: `Bearer ${session.token}` };
      const [usage, projects, notifications, onboarding] = await Promise.all([
        fetch(`${apiBaseUrl}/api/ai/usage`, { headers }).then((response) => response.ok ? response.json() : null),
        fetch(`${apiBaseUrl}/api/projects`, { headers }).then((response) => response.ok ? response.json() : { projects: [] }),
        fetch(`${apiBaseUrl}/api/notifications`, { headers }).then((response) => response.ok ? response.json() : { notifications: [] }),
        fetch(`${apiBaseUrl}/api/onboarding`, { headers }).then((response) => response.ok ? response.json() : null),
      ]);
      if (alive) setData({ usage, projects: projects.projects ?? [], notifications: notifications.notifications ?? [], onboarding });
    };
    load(); const timer = window.setInterval(load, 10000); return () => { alive = false; window.clearInterval(timer); };
  }, [apiBaseUrl, session.token]);
  const usage = data.usage;
  return <section className="view-stack"><div className="hero-row"><PageHeading eyebrow={isAdmin ? 'ADMINISTRATION / OVERVIEW' : 'MY WORKSPACE / OVERVIEW'} title={isAdmin ? t.welcomeAdmin : t.welcomeUser} text={isAdmin ? t.adminSub : t.userSub} /><div className="hero-actions"><button className="ghost-button" onClick={() => onOpen('projects')}>{t.open}</button><button className="primary-button" onClick={() => onOpen('workspace')}>{isAdmin ? t.newProject : t.runAudit}<span>+</span></button></div></div><div className="metric-grid"><Metric icon="TOK" label={t.totalTokens} value={usage ? formatNumber(usage.totalTokens) : '—'} hint="Live from AI Gateway" color="purple" /><Metric icon="$" label={t.estimatedCost} value={usage ? formatUsd(usage.estimatedCostUsd) : '$0.0000'} hint={`${usage?.budgetUtilization?.monthlyPercent ?? 0}% ${t.thisMonth}`} color="green" /><Metric icon="RUN" label={t.activeRuns} value={usage?.requests ?? 0} hint={`${usage?.failedRequests ?? 0} failed`} color="orange" /><Metric icon="SYS" label={t.health} value="99.98%" hint="All systems nominal" color="blue" /></div><div className="overview-grid"><div className="panel chart-panel"><div className="panel-head"><div><span className="panel-kicker">AI ACTIVITY</span><h3>{t.recent}</h3></div><button className="text-button" onClick={() => onOpen('ai')}>{t.open} →</button></div><div className="chart-placeholder"><div className="chart-grid"><span /><span /><span /><span /></div><div className="chart-line"><i /><i /><i /><i /><i /><i /><i /><i /><i /></div><div className="chart-labels"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div></div></div><div className="panel quick-panel"><span className="panel-kicker">QUICK ACTIONS</span><h3>{isAdmin ? t.admin : t.user}</h3><button className="action-row" onClick={() => onOpen('workspace')}><span className="action-icon">+</span><span><strong>{t.runAudit}</strong><small>AST, SAST and dependency graph</small></span><b>→</b></button><button className="action-row" onClick={() => onOpen('ai')}><span className="action-icon">AI</span><span><strong>{t.aiCenter}</strong><small>Tokens, cost and model routing</small></span><b>→</b></button></div></div><div className="overview-grid"><div className="panel activity-panel"><div className="panel-head"><div><span className="panel-kicker">PROJECTS</span><h3>{t.projects || 'Proyectos'}</h3></div><button className="text-button" onClick={() => onOpen('projects')}>{t.open} →</button></div>{data.projects.slice(0, 3).map((project) => <div className="compact-row" key={project.id}><span className="project-dot" /><div><strong>{project.name}</strong><small>{project.riskLevel} risk · {project.pipelineStatus}</small></div><span className="status-pill success">{project.status}</span></div>)}</div><div className="panel activity-panel"><div className="panel-head"><div><span className="panel-kicker">NOTIFICATIONS</span><h3>{t.notifications || 'Alertas'}</h3></div><button className="text-button" onClick={() => onOpen('notifications')}>{t.open} →</button></div>{data.notifications.slice(0, 3).map((item) => <div className="compact-row" key={item.id}><span className={`notification-dot ${item.severity}`} /><div><strong>{item.title}</strong><small>{item.message}</small></div></div>)}{!data.notifications.length && <div className="empty-state compact"><strong>{t.noActivity}</strong></div>}</div></div><div className="panel activity-panel"><div className="panel-head"><div><span className="panel-kicker">ONBOARDING</span><h3>{t.onboarding || 'Siguiente paso'}</h3></div><span className="status-pill neutral">{data.onboarding?.next || 'create_project'}</span></div><div className="onboarding-track"><span className={data.onboarding?.completed?.organization ? 'done' : ''}>1 Organización</span><span className={data.onboarding?.completed?.project ? 'done' : ''}>2 Proyecto</span><span className={data.onboarding?.completed?.firstAudit ? 'done' : ''}>3 Primera auditoría</span><span className={data.onboarding?.completed?.budget ? 'done' : ''}>4 Presupuesto</span></div></div></section>;
}

function PageHeading({ eyebrow, title, text }) { return <div className="page-heading"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{text}</p></div>; }
function Metric({ icon, label, value, hint, color }) { return <div className="metric-card"><div className={`metric-icon ${color}`}>{icon}</div><div className="metric-copy"><span>{label}</span><strong>{value}</strong><small>{hint}</small></div></div>; }
function Check({ label, text }) { return <div className="check-row"><span>✓</span><div><strong>{label}</strong><small>{text}</small></div></div>; }
function TeamView({ t, members, onSubmit, email, setEmail, role, setRole }) { return <section className="view-stack"><PageHeading eyebrow="ADMINISTRATION / TEAM" title={t.members} text="Invite collaborators and keep permissions aligned with the work they perform." /><div className="panel invite-panel"><form onSubmit={onSubmit}><input type="email" placeholder={t.email} value={email} onChange={(event) => setEmail(event.target.value)} required /><select value={role} onChange={(event) => setRole(event.target.value)}><option value="developer">{t.developer}</option><option value="viewer">{t.viewer}</option></select><button className="primary-button" type="submit">{t.invite}<span>→</span></button></form></div><div className="panel members-panel"><div className="panel-head"><div><span className="panel-kicker">ACCESS DIRECTORY</span><h3>{t.members}</h3></div><span className="status-pill success">RBAC ACTIVE</span></div>{members.length ? members.map((member) => <div className="member-row" key={member.email}><span className="profile-avatar">{member.email.slice(0, 2).toUpperCase()}</span><div><strong>{member.displayName || member.email}</strong><small>{member.email}</small></div><span className="role-tag">{member.role}</span></div>) : <div className="empty-state compact"><strong>{t.noActivity}</strong><span>Invite the first collaborator to start building together.</span></div>}</div></section>; }
function PoliciesView({ t }) { return <section className="view-stack"><PageHeading eyebrow="ADMINISTRATION / POLICIES" title={t.governanceTitle} text={t.governanceText} /><div className="policy-grid"><div className="panel policy-card"><span className="policy-number">01</span><h3>{t.rls}</h3><p>{t.rlsText}</p><span className="status-pill success">ENFORCED</span></div><div className="panel policy-card"><span className="policy-number">02</span><h3>{t.rollback}</h3><p>{t.rollbackText}</p><span className="status-pill success">READY</span></div><div className="panel policy-card"><span className="policy-number">03</span><h3>{t.ci}</h3><p>{t.ciText}</p><span className="status-pill success">CONNECTED</span></div></div></section>; }
function DeploymentView({ t, workspaceData }) { return <section className="view-stack"><PageHeading eyebrow="ADMINISTRATION / DEPLOYMENTS" title={t.deployment} text="Review approved proposals before they move from sandbox to production." /><div className="panel deployment-panel"><div className="deploy-status"><span className="status-dot" /><div><strong>{workspaceData?.proposal ? 'Proposal ready for review' : 'No pending proposals'}</strong><small>{workspaceData?.proposal ? workspaceData.proposal.plainExplanation : 'Approved workspace changes will appear here.'}</small></div></div><button className="ghost-button">View pipeline →</button></div></section>; }
function ProjectsView({ t, apiBaseUrl, session }) {
  const [projects, setProjects] = useState([]); const [name, setName] = useState('');
  const load = async () => { const response = await fetch(`${apiBaseUrl}/api/projects`, { headers: { Authorization: `Bearer ${session.token}` } }); if (response.ok) setProjects((await response.json()).projects ?? []); };
  useEffect(() => { load(); }, []);
  async function create(event) { event.preventDefault(); const response = await fetch(`${apiBaseUrl}/api/projects`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ name }) }); if (response.ok) { setName(''); load(); } }
  return <section className="view-stack"><PageHeading eyebrow="WORKSPACE / PROJECTS" title={t.projects || 'Proyectos'} text="Centraliza repositorios, riesgo, hallazgos y estado del pipeline por proyecto." /><div className="panel invite-panel"><form onSubmit={create}><input placeholder="Nombre del nuevo proyecto" value={name} onChange={(event) => setName(event.target.value)} required /><button className="primary-button" type="submit">{t.newProject || 'Crear proyecto'}<span>+</span></button></form></div><div className="project-grid">{projects.map((project) => <div className="panel project-card" key={project.id}><div className="project-card-top"><span className="project-dot" /><span className="status-pill success">{project.status}</span></div><h3>{project.name}</h3><p>{project.criticalFindings} hallazgos críticos · riesgo {project.riskLevel}</p><div className="project-meta"><span>Pipeline</span><strong>{project.pipelineStatus}</strong></div><div className="project-meta"><span>Última auditoría</span><strong>{project.lastAuditAt ? new Date(project.lastAuditAt).toLocaleString() : 'Pendiente'}</strong></div></div>)}</div></section>;
}
function NotificationsView({ t, apiBaseUrl, session }) {
  const [items, setItems] = useState([]);
  const load = async () => { const response = await fetch(`${apiBaseUrl}/api/notifications`, { headers: { Authorization: `Bearer ${session.token}` } }); if (response.ok) setItems((await response.json()).notifications ?? []); };
  useEffect(() => { load(); }, []);
  async function markRead() { await fetch(`${apiBaseUrl}/api/notifications/read-all`, { method: 'POST', headers: { Authorization: `Bearer ${session.token}` } }); load(); }
  return <section className="view-stack"><div className="hero-row"><PageHeading eyebrow="CONTROL CENTER / ALERTS" title={t.notifications || 'Alertas'} text="Seguridad, costos, fallbacks y eventos importantes de tu organización." /><button className="ghost-button" onClick={markRead}>Marcar como leídas</button></div><div className="panel notification-list">{items.length ? items.map((item) => <div className="notification-row" key={item.id}><span className={`notification-dot ${item.severity}`} /><div><strong>{item.title}</strong><p>{item.message}</p><small>{new Date(item.createdAt).toLocaleString()}</small></div><span className={`status-pill ${item.read ? 'neutral' : 'success'}`}>{item.read ? 'READ' : 'NEW'}</span></div>) : <div className="empty-state"><strong>{t.noActivity}</strong></div>}</div></section>;
}
function BudgetView({ t, apiBaseUrl, session }) {
  const [budget, setBudget] = useState(null); const [saving, setSaving] = useState(false);
  useEffect(() => { fetch(`${apiBaseUrl}/api/ai/budget`, { headers: { Authorization: `Bearer ${session.token}` } }).then((response) => response.ok ? response.json() : null).then(setBudget); }, []);
  async function save(event) { event.preventDefault(); setSaving(true); const form = new FormData(event.currentTarget); const payload = Object.fromEntries(['monthlyBudgetUsd', 'dailyBudgetUsd', 'maxOperationCostUsd', 'requireApprovalAboveUsd'].map((key) => [key, Number(form.get(key))])); const response = await fetch(`${apiBaseUrl}/api/ai/budget`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify(payload) }); if (response.ok) setBudget(await response.json()); setSaving(false); }
  if (!budget) return <section className="view-stack"><PageHeading eyebrow="ADMINISTRATION / BUDGET" title={t.budget || 'Presupuesto'} text="Cargando políticas de gasto…" /></section>;
  return <section className="view-stack"><PageHeading eyebrow="ADMINISTRATION / BUDGET" title={t.budget || 'Presupuesto'} text="Define límites organizacionales y exige aprobación para operaciones de alto costo." /><form className="panel budget-form" onSubmit={save}>{[['monthlyBudgetUsd', 'Presupuesto mensual'], ['dailyBudgetUsd', 'Presupuesto diario'], ['maxOperationCostUsd', 'Máximo por operación'], ['requireApprovalAboveUsd', 'Solicitar aprobación desde']].map(([key, label]) => <label key={key}>{label}<input name={key} type="number" min="0" step="0.01" defaultValue={budget[key]} /></label>)}<div className="budget-policy"><strong>Proveedores permitidos</strong><span>{budget.allowedProviders.join(' · ')}</span></div><button className="primary-button" disabled={saving} type="submit">{saving ? 'Guardando…' : 'Guardar política'}<span>→</span></button></form></section>;
}
