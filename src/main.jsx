import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/hanken-grotesk';
import '@fontsource-variable/bricolage-grotesque';
import App from './App';
import './index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Shows a plain page when there is no internet. It stores nothing else, so the site is never out of date.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

// A page file can be missing for a moment after an update. Load the page again, at most once a minute.
window.addEventListener('vite:preloadError', (event) => {
  if (Date.now() - Number(sessionStorage.getItem('yatrasetu_reloaded_at') || 0) < 60000) return;
  sessionStorage.setItem('yatrasetu_reloaded_at', String(Date.now()));
  event.preventDefault();
  window.location.reload();
});
