import type { AuditLog, Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { paged, paginationSchema, toSkipTake } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { scopeFor } from '../../lib/rbac.js';
import { authorize } from '../../middleware/auth.js';

/** Entities whose values reveal pay. System admins see that they changed, not the amounts. */
const PAY_ENTITIES = new Set(['EmployeeSalary', 'SalaryComponent', 'PayrollRun', 'Advance', 'Penalty', 'Grade']);

const redact = (row: AuditLog) =>
  PAY_ENTITIES.has(row.entity) ? { ...row, before: null, after: null, redacted: true } : row;

export const auditRoutes = () => {
  const router = Router();
  router.get('/', authorize('audit.read'), async (req, res) => {
    const q = paginationSchema
      .extend({ entity: z.string().optional(), entityId: z.string().optional(), userId: z.uuid().optional(), from: z.coerce.date().optional(), to: z.coerce.date().optional() })
      .parse(req.query);
    const where: Prisma.AuditLogWhereInput = {
      entity: q.entity, entityId: q.entityId, userId: q.userId, createdAt: { gte: q.from, lte: q.to },
    };
    const [rows, total] = await Promise.all([
      prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, ...toSkipTake(q) }),
      prisma.auditLog.count({ where }),
    ]);
    const canSeePay = scopeFor(req.user.role, 'payroll.manage') === 'all';
    res.json(paged(canSeePay ? rows : rows.map(redact), total, q));
  });
  return router;
};
