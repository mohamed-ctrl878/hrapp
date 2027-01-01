import type { Role } from '@prisma/client';
import type { RequestHandler } from 'express';
import { forbidden, unauthorized } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';
import { type Permission, type Scope, scopeFor } from '../lib/rbac.js';
import { verifyAccessToken } from '../lib/tokens.js';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  language: string;
  branchId: string | null;
  employeeId: string | null;
}

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by `authenticate`. */
    user: AuthUser;
    /** Set by `authorize`: how much data this request may reach. */
    scope: Scope;
  }
}

/** Loads the user on every request so deactivation and role changes apply at once. */
export const loadUser = async (token: string): Promise<AuthUser> => {
  const userId = verifyAccessToken(token);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, role: true, language: true, branchId: true, employeeId: true, isActive: true },
  });
  if (!user?.isActive) throw unauthorized();
  const { isActive: _, ...rest } = user;
  return rest;
};

export const authenticate: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw unauthorized();
  req.user = await loadUser(header.slice(7));
  next();
};

export const authorize =
  (permission: Permission): RequestHandler =>
  (req, _res, next) => {
    const scope = scopeFor(req.user.role, permission);
    if (!scope) throw forbidden();
    if (scope === 'branch' && !req.user.branchId) throw forbidden('NO_BRANCH', 'This account is not assigned to a branch');
    if (scope === 'self' && !req.user.employeeId) throw forbidden('NO_EMPLOYEE', 'This account is not linked to an employee');
    req.scope = scope;
    next();
  };
