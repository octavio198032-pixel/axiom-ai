import React, { useCallback, useEffect, useMemo, useState } from 'react';

const PROVIDER_COLORS = { openai: '#34D399', anthropic: '#F59E0B', google: '#60A5FA', unknown: '#94A3B8' };

function formatNumber(value) {
  return new Intl.NumberFormat('es-MX').format(Number(value ?? 0));
}

function formatUsd(value) {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'USD', minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(Number(value ?? 0));
}

function formatDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
}

export function AIUsagePanel({ apiBaseUrl, session, lang = 'es', styles }) {
  const [usage, setUsage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const copy = useMemo(() => lang === 'en' ? {
    title: 'AI Usage Monitor', subtitle: 'Organization-level consumption, refreshed every 10 seconds.', refresh: 'Refresh now', tokens: 'Total tokens', cost: 'Estimated cost', requests: 'Requests', fallbacks: 'Fallbacks', providers: 'By provider', recent: 'Recent operations', input: 'Input', output: 'Output', status: 'Status', updated: 'Updated', empty: 'No AI operations recorded yet.', failed: 'Could not load AI usage.', running: 'running', completed: 'completed', failedStatus: 'failed', fallback: 'fallback',
  } : {
    title: 'Monitor de consumo de IA', subtitle: 'Consumo de la organización, actualizado cada 10 segundos.', refresh: 'Actualizar ahora', tokens: 'Tokens totales', cost: 'Costo estimado', requests: 'Operaciones', fallbacks: 'Fallbacks', providers: 'Por proveedor', recent: 'Operaciones recientes', input: 'Entrada', output: 'Salida', status: 'Estado', updated: 'Actualizado', empty: 'Aún no hay operaciones de IA registradas.', failed: 'No se pudo cargar el consumo de IA.', running: 'ejecutando', completed: 'completada', failedStatus: 'fallida', fallback: 'fallback',
  }, [lang]);

  const loadUsage = useCallback(async () => {
    if (!session?.token) return;
    try {
      const response = await fetch(`${apiBaseUrl}/api/ai/usage`, {
        headers: { Authorization: `Bearer ${session.token}`, 'x-lang': lang },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || copy.failed);
      setUsage(data);
      setError(null);
    } catch (requestError) {
      setError(requestError.message || copy.failed);
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl, copy.failed, lang, session?.token]);

  useEffect(() => {
    loadUsage();
    const timer = window.setInterval(loadUsage, 10000);
    return () => window.clearInterval(timer);
  }, [loadUsage]);

  const card = { background: '#0F172A', border: '1px solid #334155', borderRadius: 8, padding: 14 };
  const muted = { color: '#94A3B8', fontSize: 12 };
  const providerEntries = Object.entries(usage?.byProvider ?? {});

  return (
    <section style={styles.card} aria-live="polite">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ margin: 0 }}>{copy.title}</h3>
          <p style={{ ...muted, margin: '6px 0 0' }}>{copy.subtitle}</p>
        </div>
        <button type="button" onClick={loadUsage} style={styles.input}>{copy.refresh}</button>
      </div>
      {error && <p style={{ color: '#FCA5A5' }}>{error}</p>}
      {loading && !usage && <p style={muted}>Cargando…</p>}
      {usage && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginTop: 16 }}>
            <div style={card}><div style={muted}>{copy.tokens}</div><strong style={{ fontSize: 22, color: '#67E8F9' }}>{formatNumber(usage.totalTokens)}</strong><div style={muted}>{formatNumber(usage.inputTokens)} {copy.input.toLowerCase()} · {formatNumber(usage.outputTokens)} {copy.output.toLowerCase()}</div></div>
            <div style={card}><div style={muted}>{copy.cost}</div><strong style={{ fontSize: 22, color: '#34D399' }}>{formatUsd(usage.estimatedCostUsd)}</strong><div style={muted}>{usage.completedRequests} {copy.completed}</div></div>
            <div style={card}><div style={muted}>{copy.requests}</div><strong style={{ fontSize: 22 }}>{formatNumber(usage.requests)}</strong><div style={muted}>{usage.failedRequests} {copy.failedStatus}</div></div>
            <div style={card}><div style={muted}>{copy.fallbacks}</div><strong style={{ fontSize: 22, color: usage.fallbackCount ? '#FBBF24' : '#34D399' }}>{formatNumber(usage.fallbackCount)}</strong><div style={muted}>{copy.fallback}</div></div>
          </div>

          <h4 style={{ marginBottom: 8 }}>{copy.providers}</h4>
          {providerEntries.length ? <div style={{ display: 'grid', gap: 8 }}>{providerEntries.map(([provider, item]) => <div key={provider} style={{ ...card, display: 'grid', gridTemplateColumns: 'minmax(100px, 1fr) repeat(3, minmax(80px, 1fr))', gap: 8, alignItems: 'center' }}><strong style={{ color: PROVIDER_COLORS[provider] || PROVIDER_COLORS.unknown }}>{provider}</strong><span style={muted}>{item.requests} req.</span><span style={muted}>{formatNumber(item.inputTokens + item.outputTokens)} tokens</span><span style={{ textAlign: 'right' }}>{formatUsd(item.estimatedCostUsd)}</span></div>)}</div> : <p style={muted}>{copy.empty}</p>}

          <h4 style={{ marginBottom: 8 }}>{copy.recent}</h4>
          {usage.recentOperations.length ? <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}><thead><tr style={{ color: '#94A3B8', textAlign: 'left' }}><th style={{ padding: 8 }}>{copy.status}</th><th style={{ padding: 8 }}>Task</th><th style={{ padding: 8 }}>Model</th><th style={{ padding: 8 }}>Tokens</th><th style={{ padding: 8 }}>Costo</th><th style={{ padding: 8 }}>{copy.updated}</th></tr></thead><tbody>{usage.recentOperations.map((operation) => <tr key={operation.operationId} style={{ borderTop: '1px solid #334155' }}><td style={{ padding: 8, color: operation.status === 'completed' ? '#34D399' : operation.status === 'failed' ? '#F87171' : '#FBBF24' }}>{operation.status === 'completed' ? copy.completed : operation.status === 'failed' ? copy.failedStatus : copy.running}{operation.fallbackUsed ? ` · ${copy.fallback}` : ''}</td><td style={{ padding: 8 }}>{operation.task}</td><td style={{ padding: 8, color: '#CBD5E1' }}>{operation.model || '—'}</td><td style={{ padding: 8 }}>{formatNumber(operation.totalTokens)}</td><td style={{ padding: 8 }}>{formatUsd(operation.estimatedCostUsd)}</td><td style={{ padding: 8, color: '#94A3B8' }}>{formatDate(operation.createdAt)}</td></tr>)}</tbody></table></div> : <p style={muted}>{copy.empty}</p>}
          <p style={{ ...muted, marginBottom: 0 }}>{copy.updated}: {formatDate(usage.updatedAt)}</p>
        </>
      )}
    </section>
  );
}
