// src/components/TeamManagerPanel.jsx
import React, { useState } from 'react';

export function TeamManagerPanel({
  apiBaseUrl = '',
  orgId,
  token,
  projectId,
  participants = [],
  lang = 'es',
  onParticipantAdded,
}) {
  const isEn = lang === 'en';
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState('developer');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!email.trim() || !projectId) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`${apiBaseUrl}/api/projects/${projectId}/members`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-org-id': orgId,
          'x-lang': lang,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ email, displayName, role, lang }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || (isEn ? 'Could not add participant' : 'No se pudo agregar el participante'));
      }
      setFeedback(data.messagePlain);
      setEmail('');
      setDisplayName('');
      if (typeof onParticipantAdded === 'function') {
        onParticipantAdded(data.participant);
      }
    } catch (err) {
      setFeedback(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section style={{ marginTop: 24, padding: 18, border: '1px solid #CBD5E1', borderRadius: 8, background: '#F8FAFC' }}>
      <h3 style={{ marginTop: 0 }}>
        {isEn ? 'Developer Team & Project Participants' : 'Equipo de Desarrollo y Participantes'}
      </h3>
      <form onSubmit={handleAdd} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        <input type="email" required placeholder={isEn ? 'Collaborator email' : 'Correo del participante'} value={email} onChange={(e) => setEmail(e.target.value)} />
        <input type="text" placeholder={isEn ? 'Display name (optional)' : 'Nombre (opcional)'} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        <select value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="developer">{isEn ? 'Developer' : 'Desarrollador'}</option>
          <option value="reviewer">{isEn ? 'Reviewer' : 'Revisor'}</option>
          <option value="viewer">{isEn ? 'Viewer' : 'Lector'}</option>
        </select>
        <button type="submit" disabled={submitting}>
          {submitting ? (isEn ? 'Adding...' : 'Agregando...') : (isEn ? 'Add participant' : 'Agregar participante')}
        </button>
      </form>
      {feedback && <p style={{ fontSize: 13, color: '#0369A1' }}>{feedback}</p>}
      <ul style={{ margin: 0, paddingLeft: 18 }}>
        {participants.map((p) => (
          <li key={p.id ?? p.email} style={{ fontSize: 14, marginBottom: 4 }}>
            <strong>{p.displayName || p.email}</strong> ({p.email}) — <span>{p.role}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
