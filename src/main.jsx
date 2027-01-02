import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import App from './App';
import './index.css';
import './look.css';
import './look-pages.css';
import './look-home.css';
import { preloadPage } from './routes/publicPages';
import { watchTheme } from './utils/theme';

// The build wrote some pages as finished HTML (class "still"). They stay on the screen until their program is here, and nothing slides in a second time.
const root = document.getElementById('root');
// Installed on a phone, as the Android app or from the browser: some things of a website are left out, and the bar with the four places is always there.
if (window.matchMedia?.('(display-mode: standalone)').matches || new URLSearchParams(window.location.search).get('from') === 'app') document.documentElement.classList.add('in-app');
watchTheme();
const app = <StrictMode><App /></StrictMode>;
const fresh = () => createRoot(root).render(app);
// The date and what the browser knows about the visitor differ from the build: React puts that right by itself.
if (root.classList.contains('still')) preloadPage(window.location.pathname.replace(/\/+$/, '')).then(() => hydrateRoot(root, app, { onRecoverableError() {} }), fresh);
else fresh();

// Shows a plain page when there is no internet. It stores nothing else, so the site is never out of date.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

// A page file can be missing for a moment after an update. Load the page again, at most once a minute.
// Who leaves while a file is still on its way makes Firefox and Safari report the same fault: loading again then would hold the visitor on the old page.
let leftAt = -Infinity;
window.addEventListener('beforeunload', () => { leftAt = performance.now(); });
window.addEventListener('vite:preloadError', (event) => {
  if (performance.now() - leftAt < 15000) return;
  if (Date.now() - Number(sessionStorage.getItem('yatrasetu_reloaded_at') || 0) < 60000) return;
  sessionStorage.setItem('yatrasetu_reloaded_at', String(Date.now()));
  event.preventDefault();
  window.location.reload();
});
