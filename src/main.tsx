import React from 'react';
import { createRoot } from 'react-dom/client';
import { UnifiedPlatformApp } from './components/UnifiedPlatformApp.jsx';
import './styles.css';

interface RuntimeConfig {
  apiBaseUrl?: string;
}

const runtimeConfig = (window as Window & { AXIOM_CONFIG?: RuntimeConfig }).AXIOM_CONFIG;
const apiBaseUrl = runtimeConfig?.apiBaseUrl ?? import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000';
const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('No se encontró el elemento raíz #root.');
}

createRoot(rootElement).render(
  <React.StrictMode>
    <UnifiedPlatformApp apiBaseUrl={apiBaseUrl} />
  </React.StrictMode>,
);
