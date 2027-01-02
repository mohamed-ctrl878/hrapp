import { KeyRound, Languages, LogOut, Menu } from 'lucide-react';
import { Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { toggleLanguage } from '../i18n';
import { api } from '../lib/api';
import { usePages } from '../pages/registry';
import { EmployeeSearch } from './EmployeeSearch';
import { NotificationBell } from './NotificationBell';
import { Button } from './ui';

export const Layout = () => {
  const { t } = useTranslation();
  const { user, signOut } = useAuth();
  const pages = usePages();
  const { pathname } = useLocation();
  // Remembers where the menu was opened, so navigating closes it.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const switchLanguage = async () => {
    const language = await toggleLanguage();
    await api.patch('/auth/me', { language }).catch(() => undefined);
  };
  return (
    <div className="shell">
      <aside className={open ? 'sidebar open' : 'sidebar'}>
        <div className="brand"><img src="/favicon.svg" alt="" width={28} height={28} />{t('app.name')}</div>
        <nav aria-label={t('app.menu')}>
          {pages.map(({ path, label, icon: Icon }) => <NavLink key={path} to={path}><Icon size={18} aria-hidden />{t(label)}</NavLink>)}
        </nav>
      </aside>
      {open && <div className="scrim" onClick={() => setOpenAt(null)} />}
      <div className="main">
        <div className="topbar">
          <Button variant="ghost" className="menu-btn" aria-label={t('app.menu')} onClick={() => setOpenAt(pathname)}><Menu size={20} /></Button>
          <div className="who"><strong dir="auto">{user!.name}</strong><span className="muted">{t(`enums.role.${user!.role}`)}</span></div>
          <EmployeeSearch />
          <NotificationBell />
          <Button variant="ghost" onClick={() => void switchLanguage()}><Languages size={17} />{t('app.switchLanguage')}</Button>
          <NavLink className="btn btn-ghost" to="/account" aria-label={t('account.title')} title={t('account.title')}><KeyRound size={17} /></NavLink>
          <Button variant="ghost" aria-label={t('app.signOut')} title={t('app.signOut')} onClick={() => void signOut()}><LogOut size={17} /></Button>
        </div>
        <main><Suspense fallback={<p className="muted">{t('common.loading')}</p>}><Outlet /></Suspense></main>
      </div>
    </div>
  );
};
