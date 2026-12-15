// src/components/RegisterGate.jsx
import React, { useState } from 'react';

export function RegisterGate({ apiBaseUrl = '', orgId, lang = 'es', onRegistered }) {
  const isEn = lang === 'en';
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${apiBaseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-lang': lang },
        body: JSON.stringify({ email, displayName, password, orgId, lang }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || (isEn ? 'Registration failed' : 'Error al registrarse'));
      }
      if (typeof onRegistered === 'function') {
        onRegistered(data);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ maxWidth: 420, margin: '40px auto', padding: 24, border: '1px solid #CBD5E1', borderRadius: 10, fontFamily: 'Inter, sans-serif' }}>
      <h2 style={{ marginTop: 0 }}>{isEn ? 'Create Account' : 'Crear Cuenta'}</h2>
      {error && <div role="alert" style={{ padding: 10, marginBottom: 12, background: '#FEF2F2', color: '#B91C1C', borderRadius: 6, fontSize: 13 }}>{error}</div>}
      <div style={{ marginBottom: 12 }}>
        <label style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>{isEn ? 'Display Name' : 'Nombre'}</label>
        <input type="text" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Alex Dev" style={{ width: '100%', padding: 8 }} />
      </div>
      <div style={{ marginBottom: 12 }}>
        <label style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>{isEn ? 'Email' : 'Correo electrónico'}</label>
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="dev@empresa.com" style={{ width: '100%', padding: 8 }} />
      </div>
      <div style={{ marginBottom: 16 }}>
        <label style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>{isEn ? 'Password' : 'Contraseña'}</label>
        <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" style={{ width: '100%', padding: 8 }} />
      </div>
      <button type="submit" disabled={loading}>{loading ? (isEn ? 'Creating...' : 'Creando...') : (isEn ? 'Register' : 'Registrarse')}</button>
    </form>
  );
}
