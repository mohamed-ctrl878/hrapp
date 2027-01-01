import { Prisma, Role } from '@prisma/client';
import * as argon2 from '@node-rs/argon2';
import { Router } from 'express';
import { z } from 'zod';
import { audit } from '../../lib/audit.js';
import { badRequest } from '../../lib/errors.js';
import { idParam, paged, paginationSchema, toSkipTake } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { disconnectUser } from '../../lib/realtime.js';
import { authorize } from '../../middleware/auth.js';
import { createUserSchema, updateUserSchema } from './schemas.js';

const select = {
  id: true, email: true, name: true, role: true, language: true, isActive: true,
  branchId: true, branch: { select: { id: true, name: true, nameEn: true } }, employeeId: true, employee: { select: { code: true, name: true, nameEn: true } }, lastLoginAt: true, createdAt: true,
} satisfies Prisma.UserSelect;

const assertRoleLinks = (u: { role: Role; branchId?: string | null; employeeId?: string | null }) => {
  if (u.role === 'EMPLOYEE' && !u.employeeId) throw badRequest('EMPLOYEE_REQUIRED', 'An employee account needs an employee code');
  if (u.role === 'BRANCH_MANAGER' && !u.branchId) throw badRequest('BRANCH_REQUIRED', 'A branch manager needs a branch');
};

/** undefined leaves the link alone, null removes it. */
const resolveEmployee = async (code: string | null | undefined) => {
  if (!code) return code === undefined ? undefined : null;
  const employee = await prisma.employee.findUnique({ where: { code }, select: { id: true } });
  if (!employee) throw badRequest('EMPLOYEE_CODE_UNKNOWN', 'No employee has this code');
  return employee.id;
};

export const userRoutes = () => {
  const router = Router();
  router.use(authorize('users.manage'));

  router.get('/', async (req, res) => {
    const q = paginationSchema.extend({ search: z.string().optional(), role: z.enum(Role).optional() }).parse(req.query);
    const where: Prisma.UserWhereInput = {
      role: q.role,
      ...(q.search && { OR: [{ name: { contains: q.search, mode: 'insensitive' } }, { email: { contains: q.search, mode: 'insensitive' } }] }),
    };
    const [rows, total] = await Promise.all([
      prisma.user.findMany({ where, select, orderBy: { createdAt: 'desc' }, ...toSkipTake(q) }),
      prisma.user.count({ where }),
    ]);
    res.json(paged(rows, total, q));
  });

  router.post('/', async (req, res) => {
    const { password, employeeCode, ...fields } = createUserSchema.parse(req.body);
    const body = { ...fields, employeeId: await resolveEmployee(employeeCode) };
    assertRoleLinks(body);
    const passwordHash = await argon2.hash(password);
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({ data: { ...body, passwordHash }, select });
      await audit(tx, req, { action: 'CREATE', entity: 'User', entityId: created.id, after: created });
      return created;
    });
    res.status(201).json({ data: user });
  });

  router.put('/:id', async (req, res) => {
    const id = idParam(req.params);
    const { password, employeeCode, ...fields } = updateUserSchema.parse(req.body);
    const employeeId = await resolveEmployee(employeeCode);
    const body = { ...fields, ...(employeeId !== undefined && { employeeId }) };
    const before = await prisma.user.findUniqueOrThrow({ where: { id }, select });
    const next = { ...before, ...body };
    assertRoleLinks(next);
    if (id === req.user.id && (next.role !== before.role || !next.isActive)) {
      throw badRequest('SELF_LOCKOUT', 'You cannot change your own role or deactivate your own account');
    }
    const passwordHash = password ? await argon2.hash(password) : undefined;
    const user = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({ where: { id }, data: { ...body, passwordHash }, select });
      if (passwordHash || !updated.isActive) {
        await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date(0) } });
      }
      await audit(tx, req, { action: passwordHash ? 'UPDATE_WITH_PASSWORD' : 'UPDATE', entity: 'User', entityId: id, before, after: updated });
      return updated;
    });
    if (!user.isActive) disconnectUser(id);
    res.json({ data: user });
  });

  return router;
};
