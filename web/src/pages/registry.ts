import { Building2, History, type LucideIcon, Settings, UserCog } from 'lucide-react';
import { type ComponentType, lazy, type LazyExoticComponent } from 'react';
import { useAuth } from '../auth/AuthContext';

export interface PageDef {
  path: string;
  label: string;
  permission: string;
  icon: LucideIcon;
  component: LazyExoticComponent<ComponentType>;
}

/** Menu order. Each page shows only to roles that hold its permission. */
export const PAGES: PageDef[] = [
  { path: '/organization', label: 'org.title', permission: 'org.read', icon: Building2, component: lazy(() => import('./Organization')) },
  { path: '/users', label: 'users.title', permission: 'users.manage', icon: UserCog, component: lazy(() => import('./Users')) },
  { path: '/settings', label: 'settings.title', permission: 'settings.manage', icon: Settings, component: lazy(() => import('./Settings')) },
  { path: '/audit', label: 'audit.title', permission: 'audit.read', icon: History, component: lazy(() => import('./Audit')) },
];

export const usePages = () => {
  const { can } = useAuth();
  return PAGES.filter((p) => can(p.permission));
};
