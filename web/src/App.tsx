import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { Layout } from './components/Layout';
import { ToastProvider } from './components/ui';
import { ApiError } from './lib/api';
import { Login } from './pages/Login';
import { usePages } from './pages/registry';

const Account = lazy(() => import('./pages/Account'));

const Shell = () => {
  const { t } = useTranslation();
  const { user, ready } = useAuth();
  const pages = usePages();
  if (!ready) return <p className="muted pad">{t('common.loading')}</p>;
  if (!user) return <Login />;
  return (
    <Routes>
      <Route element={<Layout />}>
        {pages.map(({ path, component: Page }) => <Route key={path} path={path} element={<Page />} />)}
        {pages.map(({ path, detail: Detail }) => Detail && <Route key={`${path}/:id`} path={`${path}/:id`} element={<Detail />} />)}
        <Route path="/account" element={<Account />} />
        <Route path="*" element={pages[0] ? <Navigate to={pages[0].path} replace /> : <p className="empty">{t('app.noAccess')}</p>} />
      </Route>
    </Routes>
  );
};

export const App = () => {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 15_000, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) } },
  }));
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <BrowserRouter><AuthProvider><Shell /></AuthProvider></BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
};
