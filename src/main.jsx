import React from 'react';
import { createRoot } from 'react-dom/client';
import { UnifiedPlatformApp } from './components/UnifiedPlatformApp.jsx';
import './styles.css';

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <UnifiedPlatformApp apiBaseUrl={apiBaseUrl} />
  </React.StrictMode>,
);
