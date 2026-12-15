// src/components/LoginGate.jsx
import React, { useState } from 'react';

export function LoginGate({ apiBaseUrl = '', lang = 'es', onAuthenticated }) {
  const isEn = lang === 'en';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${apiBaseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-lang': lang },
        body: JSON.stringify({ email, password, lang }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || (isEn ? 'Sign in failed' : 'Error al iniciar sesión'));
      }
      if (typeof onAuthenticated === 'function') {
        onAuthenticated(data);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        maxWidth: 420,
        margin: '40px auto',
        padding: 24,
        border: '1px solid #CBD5E1',
        borderRadius: 10,
        fontFamily: 'Inter, sans-serif',
      }}
    >
      <h2 style={{ marginTop: 0 }}>
        {isEn ? 'Sign In to Workspace' : 'Iniciar Sesión en el Espacio'}
      </h2>
      {error && (
        <div role="alert" style={{ padding: 10, marginBottom: 12, background: '#FEF2F2', color: '#B91C1C', borderRadius: 6 }}>
          {error}
        </div>
      )}
      <div style={{ marginBottom: 12 }}>
        <label style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>
          {isEn ? 'Email' : 'Correo electrónico'}
        </label>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="dev@empresa.com"
          style={{ width: '100%', padding: 8 }}
        />
      </div>
      <div style={{ marginBottom: 16 }}>
        <label style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>
          {isEn ? 'Password' : 'Contraseña'}
        </label>
        <input
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          style={{ width: '100%', padding: 8 }}
        />
      </div>
      <button type="submit" disabled={loading}>
        {loading ? (isEn ? 'Signing in...' : 'Ingresando...') : (isEn ? 'Sign in' : 'Iniciar sesión')}
      </button>
    </form>
  );
}
