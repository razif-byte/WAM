import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Register PWA Service Worker safely: avoids SecurityError ("The operation is insecure.")
// in Firefox/Safari when running inside a cross-origin preview iframe, while enabling
// full PWA offline caching in standalone/top-level deployments.
try {
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    const inIframe = window.self !== window.top;
    if (!inIframe || window.location.hostname === 'localhost') {
      import('virtual:pwa-register')
        .then(({ registerSW }) => {
          registerSW({
            onRegisterError() {
              // Ignore service worker registration errors in restricted contexts
            },
          });
        })
        .catch(() => {});
    }
  }
} catch {
  // Ignore SecurityError when accessing navigator.serviceWorker in restricted contexts
}

createRoot(document.getElementById('root')!).render(<App />);
