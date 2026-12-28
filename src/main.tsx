import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AdminPortalApp } from './components/AdminPortalApp.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { FirebaseProvider } from './components/FirebaseProvider.tsx';
import { BrandingProvider } from './lib/branding.tsx';
import { LanguageProvider } from './lib/i18n.tsx';
import { ThemeProvider } from './lib/theme.tsx';
import { registerSW } from 'virtual:pwa-register';
import './index.css';

registerSW({ immediate: true });

function isAdminLocation(): boolean {
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return (
    path === '/admin' ||
    path.startsWith('/admin/') ||
    hash === '#/admin' ||
    hash.startsWith('#/admin/')
  );
}

function RootRouter() {
  const [adminMode, setAdminMode] = useState<boolean>(isAdminLocation);

  useEffect(() => {
    const syncRoute = () => setAdminMode(isAdminLocation());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  function openStorefront() {
    window.history.pushState(null, '', '/');
    setAdminMode(false);
  }

  return adminMode ? (
    <AdminPortalApp onOpenStorefront={openStorefront} />
  ) : (
    <App />
  );
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ThemeProvider>
      <LanguageProvider>
        <BrandingProvider>
          <FirebaseProvider>
            <RootRouter />
          </FirebaseProvider>
        </BrandingProvider>
      </LanguageProvider>
    </ThemeProvider>
  </ErrorBoundary>
);
