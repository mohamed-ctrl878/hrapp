import type { Role } from '@prisma/client';

/** How much data a permission reaches: everything, the user's branch, or the user's own record. */
export type Scope = 'all' | 'branch' | 'self';

const HR = 'HR_MANAGER', BRANCH = 'BRANCH_MANAGER', EMPLOYEE = 'EMPLOYEE', ADMIN = 'SYSTEM_ADMIN';

/** The RBAC matrix. A role that is missing from a row has no access. */
export const PERMISSIONS = {
  'employees.read': { [HR]: 'all', [BRANCH]: 'branch', [EMPLOYEE]: 'self' },
  'employees.write': { [HR]: 'all', [BRANCH]: 'branch' },
  /** Which papers every employee must have. */
  'documents.configure': { [HR]: 'all' },
  'org.read': { [HR]: 'all', [BRANCH]: 'branch' },
  'org.write': { [HR]: 'all' },
  /** Branch names only, needed to place users and devices. */
  'branches.lookup': { [HR]: 'all', [BRANCH]: 'branch', [ADMIN]: 'all' },
  'shifts.read': { [HR]: 'all', [BRANCH]: 'branch', [EMPLOYEE]: 'self' },
  'shifts.write': { [HR]: 'all', [BRANCH]: 'branch' },
  'attendance.read': { [HR]: 'all', [BRANCH]: 'branch', [EMPLOYEE]: 'self' },
  'attendance.write': { [HR]: 'all', [BRANCH]: 'branch' },
  'payroll.manage': { [HR]: 'all' },
  'payslips.read': { [HR]: 'all', [EMPLOYEE]: 'self' },
  'penalties.read': { [HR]: 'all', [BRANCH]: 'branch', [EMPLOYEE]: 'self' },
  'penalties.create': { [HR]: 'all', [BRANCH]: 'branch' },
  'penalties.approve': { [HR]: 'all', [BRANCH]: 'branch' },
  'penalties.configure': { [HR]: 'all' },
  'leaves.read': { [HR]: 'all', [BRANCH]: 'branch', [EMPLOYEE]: 'self' },
  'leaves.request': { [HR]: 'all', [BRANCH]: 'self', [EMPLOYEE]: 'self' },
  'leaves.approve': { [HR]: 'all', [BRANCH]: 'branch' },
  'leaves.configure': { [HR]: 'all' },
  'devices.read': { [HR]: 'all', [ADMIN]: 'all' },
  'devices.manage': { [ADMIN]: 'all' },
  'users.manage': { [ADMIN]: 'all' },
  'settings.manage': { [ADMIN]: 'all' },
  'audit.read': { [HR]: 'all', [ADMIN]: 'all' },
  'reports.read': { [HR]: 'all', [BRANCH]: 'branch', [EMPLOYEE]: 'self' },
  'reports.email': { [HR]: 'all', [BRANCH]: 'branch' },
  'dashboard.read': { [HR]: 'all', [BRANCH]: 'branch' },
} as const satisfies Record<string, Partial<Record<Role, Scope>>>;

export type Permission = keyof typeof PERMISSIONS;

export const scopeFor = (role: Role, permission: Permission): Scope | undefined =>
  (PERMISSIONS[permission] as Partial<Record<Role, Scope>>)[role];

export const permissionsOf = (role: Role): Partial<Record<Permission, Scope>> =>
  Object.fromEntries(
    (Object.keys(PERMISSIONS) as Permission[]).flatMap((p) => {
      const scope = scopeFor(role, p);
      return scope ? [[p, scope]] : [];
    }),
  );
