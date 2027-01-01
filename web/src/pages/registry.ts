import { Building2, CalendarClock, CalendarOff, FileChartColumn, Fingerprint, Gavel, History, LayoutDashboard, type LucideIcon, Router, Settings, UserCog, UserRound, Users, Wallet } from 'lucide-react';
import { type ComponentType, lazy, type LazyExoticComponent } from 'react';
import { type Scope, useAuth } from '../auth/AuthContext';

export interface PageDef {
  path: string;
  label: string;
  permission: string;
  icon: LucideIcon;
  component: LazyExoticComponent<ComponentType>;
  /** Shown only when the permission has one of these scopes. */
  scopes?: Scope[];
  /** Page for one record, at `path/:id`. */
  detail?: LazyExoticComponent<ComponentType>;
}

const EmployeeProfile = lazy(() => import('./EmployeeProfile'));
const STAFF: Scope[] = ['all', 'branch'];

/** Menu order. Each page shows only to roles that hold its permission. */
export const PAGES: PageDef[] = [
  { path: '/dashboard', label: 'dashboard.title', permission: 'dashboard.read', icon: LayoutDashboard, component: lazy(() => import('./Dashboard')) },
  { path: '/employees', label: 'employees.title', permission: 'employees.read', scopes: STAFF, icon: Users, component: lazy(() => import('./Employees')), detail: EmployeeProfile },
  { path: '/me', label: 'employees.myProfile', permission: 'employees.read', scopes: ['self'], icon: UserRound, component: EmployeeProfile },
  { path: '/attendance', label: 'attendance.title', permission: 'attendance.read', scopes: STAFF, icon: Fingerprint, component: lazy(() => import('./Attendance')) },
  { path: '/leaves', label: 'leaves.title', permission: 'leaves.read', icon: CalendarOff, component: lazy(() => import('./Leaves')) },
  { path: '/penalties', label: 'penalties.mine', permission: 'penalties.read', icon: Gavel, component: lazy(() => import('./Penalties')) },
  { path: '/payroll', label: 'payroll.title', permission: 'payroll.manage', icon: Wallet, component: lazy(() => import('./Payroll')), detail: lazy(() => import('./PayrollRun')) },
  { path: '/reports', label: 'reports.title', permission: 'reports.read', icon: FileChartColumn, component: lazy(() => import('./Reports')) },
  { path: '/shifts', label: 'shifts.title', permission: 'shifts.read', scopes: STAFF, icon: CalendarClock, component: lazy(() => import('./Shifts')) },
  { path: '/organization', label: 'org.title', permission: 'org.read', icon: Building2, component: lazy(() => import('./Organization')) },
  { path: '/devices', label: 'devices.title', permission: 'devices.read', icon: Router, component: lazy(() => import('./Devices')) },
  { path: '/users', label: 'users.title', permission: 'users.manage', icon: UserCog, component: lazy(() => import('./Users')) },
  { path: '/settings', label: 'settings.title', permission: 'settings.manage', icon: Settings, component: lazy(() => import('./Settings')) },
  { path: '/audit', label: 'audit.title', permission: 'audit.read', icon: History, component: lazy(() => import('./Audit')) },
];

export const usePages = () => {
  const { user } = useAuth();
  return PAGES.filter((p) => {
    const scope = user?.permissions[p.permission];
    return scope && (!p.scopes || p.scopes.includes(scope));
  });
};
