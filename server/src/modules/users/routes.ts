import { Prisma, Role } from '@prisma/client';
import * as argon2 from '@node-rs/argon2';
import { Router } from 'express';
import { z } from 'zod';
import { audit } from '../../lib/audit.js';
import { badRequest } from '../../lib/errors.js';
import { idParam, paged, paginationSchema, toSkipTake } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { authorize } from '../../middleware/auth.js';
import { createUserSchema, updateUserSchema } from './schemas.js';

const select = {
  id: true, email: true, name: true, role: true, language: true, isActive: true,
  branchId: true, branch: { select: { id: true, name: true, nameEn: true } }, employeeId: true, lastLoginAt: true, createdAt: true,
} satisfies Prisma.UserSelect;

const assertRoleLinks = (u: { role: Role; branchId?: string | null }) => {
  if (u.role === 'BRANCH_MANAGER' && !u.branchId) throw badRequest('BRANCH_REQUIRED', 'A branch manager needs a branch');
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
    const { password, ...body } = createUserSchema.parse(req.body);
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
    const { password, ...body } = updateUserSchema.parse(req.body);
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
    res.json({ data: user });
  });

  return router;
};
