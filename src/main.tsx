import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './styles/globals.css';
import i18n from './i18n';
import { registerSW } from 'virtual:pwa-register';
import { toast } from 'sonner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initSentryWhenIdle } from './lib/sentry';

// Sentry loads after the page is interactive (see src/lib/sentry.ts), not before it.
initSentryWhenIdle();

const CHUNK_RELOAD_KEY = 'chunk-reload-at';
// A second missing chunk within this long means reloading does not help.
const CHUNK_RELOAD_GAP_MS = 60_000;

// A deploy removes the previous build's files, so an open tab can fail to load one of them.
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY));
  if (Date.now() - last < CHUNK_RELOAD_GAP_MS) return;
  sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
  event.preventDefault();
  window.location.reload();
});

// A new version waits until the user agrees, so a reply being read is never reloaded away.
const updateSW = registerSW({
  onNeedRefresh() {
    toast(i18n.t('update.available'), {
      duration: Infinity,
      action: { label: i18n.t('update.refresh'), onClick: () => void updateSW(true) },
    });
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
