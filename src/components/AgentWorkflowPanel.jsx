import React, { useEffect, useMemo, useState } from 'react';

const ACTIVE_STATES = ['executing', 'validating', 'repairing', 'revalidating'];
const TERMINAL_STATES = ['ready_for_approval', 'needs_review', 'blocked', 'delivered'];

const COPY = {
    es: {
    eyebrow: 'AGENT CONTROL / LIVE', title: 'Ejecución multiagente', intro: 'Observa cómo AXIOM asigna habilidades, coordina agentes y valida cada resultado sin perder trazabilidad.', goal: 'Objetivo del workflow', placeholder: 'Ej.: Crear una aplicación de gestión de inventario', mode: 'Modo de funcionamiento', automatic: 'Automático inteligente', supervised: 'Supervisado', manual: 'Manual o dirigido', create: 'Crear plan', run: 'Iniciar ejecución', running: 'Workflow en ejecución', idle: 'Sin workflow activo', progress: 'Progreso', tasks: 'Tareas', agents: 'Agentes', validation: 'Validación', repairs: 'Reparaciones', cost: 'Costo', plan: 'Plan de tareas', audit: 'Línea de auditoría', dependencies: 'Dependencias', waiting: 'Esperando dependencias', completed: 'Completada', pending: 'Pendiente', failed: 'Fallida', runningTask: 'En ejecución', ready_for_approval: 'Listo para aprobación', needs_review: 'Requiere revisión', blocked: 'Bloqueado', delivered: 'Entregado', draft: 'Borrador', planned: 'Planificado', validating: 'Validando', repairing: 'Reparando', revalidating: 'Revalidando', noWorkflow: 'Crea un objetivo para visualizar el plan y sus agentes.', manualConfirm: 'El modo manual requiere confirmar la ejecución desde el botón.', refreshed: 'Actualizado en tiempo real', refresh: 'Actualizar', export: 'Exportar', retry: 'Reintentar', unknown: 'Desconocido', error: 'No se pudo cargar el workflow.'
  },
    en: {
    eyebrow: 'AGENT CONTROL / LIVE', title: 'Multi-agent execution', intro: 'Watch AXIOM assign skills, coordinate agents and validate every result with full traceability.', goal: 'Workflow goal', placeholder: 'e.g. Build an inventory management application', mode: 'Operating mode', automatic: 'Intelligent automatic', supervised: 'Supervised', manual: 'Manual or directed', create: 'Create plan', run: 'Start execution', running: 'Workflow running', idle: 'No active workflow', progress: 'Progress', tasks: 'Tasks', agents: 'Agents', validation: 'Validation', repairs: 'Repairs', cost: 'Cost', plan: 'Task plan', audit: 'Audit timeline', dependencies: 'Dependencies', waiting: 'Waiting for dependencies', completed: 'Completed', pending: 'Pending', failed: 'Failed', runningTask: 'Running', ready_for_approval: 'Ready for approval', needs_review: 'Needs review', blocked: 'Blocked', delivered: 'Delivered', draft: 'Draft', planned: 'Planned', validating: 'Validating', repairing: 'Repairing', revalidating: 'Revalidating', noWorkflow: 'Create a goal to visualize its plan and agents.', manualConfirm: 'Manual mode requires explicit confirmation from the button.', refreshed: 'Live updated', refresh: 'Refresh', export: 'Export', retry: 'Retry', unknown: 'Unknown', error: 'The workflow could not be loaded.'
  },
};

const STATUS_LABELS = { architecture: 'Arquitectura', database: 'Base de datos', backend: 'Backend', frontend: 'Frontend', testing: 'Testing', security: 'Seguridad' };
function taskName(task) { return STATUS_LABELS[task.id?.split(':').pop()] || task.title; }
function statusLabel(status, t) { return t[status] || status?.replaceAll('_', ' ') || t.unknown; }

export function AgentWorkflowPanel({ apiBaseUrl, session, lang = 'es' }) {
  const t = COPY[lang] ?? COPY.es;
  const [goal, setGoal] = useState('');
  const [mode, setMode] = useState('automatic');
  const [workflow, setWorkflow] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const headers = useMemo(() => ({ Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json', 'x-lang': lang }), [session.token, lang]);
  const active = workflow && ACTIVE_STATES.includes(workflow.status);
  const tasks = workflow?.tasks ?? [];
  const completed = tasks.filter((task) => ['completed', 'validated'].includes(task.status)).length;
  const progress = tasks.length ? Math.round((completed / tasks.length) * 100) : 0;

  async function createWorkflow(event) {
    event.preventDefault(); setBusy(true); setError(null);
    try {
      const response = await fetch(`${apiBaseUrl}/api/agent-workflows`, { method: 'POST', headers, body: JSON.stringify({ goal, mode }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || t.error);
      setWorkflow(data);
    } catch (requestError) { setError(requestError.message); } finally { setBusy(false); }
  }

  async function refresh() {
    if (!workflow?.id) return;
    try {
      const response = await fetch(`${apiBaseUrl}/api/agent-workflows/${workflow.id}`, { headers });
      const data = await response.json();
      if (response.ok) setWorkflow(data);
    } catch (requestError) { setError(requestError.message); }
  }

  async function runWorkflow() {
    if (!workflow?.id) return;
    setBusy(true); setError(null); setWorkflow((current) => ({ ...current, status: 'executing' }));
    try {
      const response = await fetch(`${apiBaseUrl}/api/agent-workflows/${workflow.id}/run`, { method: 'POST', headers, body: JSON.stringify({ confirm: mode === 'manual' }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || t.error);
      setWorkflow(data);
    } catch (requestError) { setError(requestError.message); await refresh(); } finally { setBusy(false); }
  }

  function exportWorkflow() {
    if (!workflow) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(workflow, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = `axiom-workflow-${workflow.id}.json`; link.click(); URL.revokeObjectURL(url);
  }

  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setInterval(refresh, 1500);
    refresh();
    return () => window.clearInterval(timer);
  }, [workflow?.id, workflow?.status]);

  return <section className="view-stack agent-view">
    <div className="hero-row"><PageHeading eyebrow={t.eyebrow} title={t.title} text={t.intro} /><span className={`status-pill ${active ? 'success' : 'neutral'}`}>{active ? '● LIVE' : t.idle}</span></div>
    <form className="panel agent-launcher" onSubmit={createWorkflow}>
      <div><span className="panel-kicker">WORKFLOW PLANNER</span><h3>{t.goal}</h3><p className="muted">{t.noWorkflow}</p></div>
      <textarea value={goal} onChange={(event) => setGoal(event.target.value)} placeholder={t.placeholder} required />
      <div className="agent-launcher-row"><label><span>{t.mode}</span><select value={mode} onChange={(event) => setMode(event.target.value)}><option value="automatic">{t.automatic}</option><option value="supervised">{t.supervised}</option><option value="manual">{t.manual}</option></select></label><button className="primary-button" disabled={busy || !goal.trim()} type="submit">{t.create}<span>+</span></button></div>
    </form>
    {error && <div className="alert error">{error}<button onClick={() => setError(null)}>×</button></div>}
    {workflow && <>
      <div className="agent-metric-grid"><Metric label={t.progress} value={`${progress}%`} hint={statusLabel(workflow.status, t)} color="purple" /><Metric label={t.tasks} value={`${completed}/${tasks.length}`} hint={t.plan} color="blue" /><Metric label={t.repairs} value={workflow.repairAttempts ?? 0} hint={`${workflow.validationRounds ?? 0} ${t.validation.toLowerCase()}`} color="orange" /><Metric label={t.cost} value={`$${Number(workflow.costUsd ?? 0).toFixed(4)}`} hint={workflow.mode} color="green" /></div>
      <div className="agent-grid"><div className="panel agent-plan"><div className="panel-head"><div><span className="panel-kicker">{t.plan.toUpperCase()}</span><h3>{workflow.goal}</h3></div><span className={`status-pill ${workflow.status === 'ready_for_approval' ? 'success' : 'neutral'}`}>{statusLabel(workflow.status, t)}</span></div><div className="workflow-actions"><button className="ghost-button small" disabled={busy} onClick={refresh}>{t.refresh}<span>↻</span></button><button className="ghost-button small" onClick={exportWorkflow}>{t.export}<span>↓</span></button></div><div className="progress-track"><span style={{ width: `${progress}%` }} /></div><div className="task-list">{tasks.map((task) => <TaskRow key={task.id} task={task} t={t} />)}</div>{workflow.mode === 'manual' && <p className="agent-note">{t.manualConfirm}</p>}{['draft', 'planned', 'needs_review'].includes(workflow.status) && <button className="primary-button small" disabled={busy} onClick={runWorkflow}>{busy ? t.running : t.run}<span>→</span></button>}</div>
        <div className="panel agent-audit"><div className="panel-head"><div><span className="panel-kicker">{t.audit.toUpperCase()}</span><h3>{active ? t.running : statusLabel(workflow.status, t)}</h3></div><span className="live-label"><span className="signal-dot" /> {t.refreshed}</span></div><div className="audit-timeline">{(workflow.audit ?? []).slice().reverse().slice(0, 12).map((event) => <div className="audit-event" key={event.id}><span className="audit-dot" /><div><strong>{event.type}</strong><small>{event.taskId?.split(':').pop() || event.reason || 'workflow'} · {new Date(event.at).toLocaleTimeString()}</small></div></div>)}</div></div></div>
    </>}
  </section>;
}

function TaskRow({ task, t }) {
  const taskStatus = task.status === 'running' ? 'runningTask' : task.status;
  return <div className="agent-task-row"><span className={`task-status-dot ${task.status}`} /><div className="agent-task-main"><strong>{taskName(task)}</strong><small>{task.title}</small></div><div className="agent-task-agent"><strong>{task.agentId}</strong><small>{task.skill}</small></div><span className={`status-pill ${task.status === 'completed' ? 'success' : 'neutral'}`}>{statusLabel(taskStatus, t)}</span></div>;
}

function Metric({ label, value, hint, color }) { return <div className="metric-card agent-metric"><div className={`metric-icon ${color}`}>AG</div><div className="metric-copy"><span>{label}</span><strong>{value}</strong><small>{hint}</small></div></div>; }
function PageHeading({ eyebrow, title, text }) { return <div className="page-heading"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{text}</p></div>; }
