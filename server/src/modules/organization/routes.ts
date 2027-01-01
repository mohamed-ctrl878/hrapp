import type { Router } from 'express';
import { z } from 'zod';
import { crudRoutes } from '../../lib/crud.js';
import { badRequest } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { scopeFor } from '../../lib/rbac.js';
import { moneySchema, nameSchema, offDaysSchema, optionalText, timeSchema, timezoneSchema } from '../../lib/schemas.js';
import { authorize } from '../../middleware/auth.js';

export const branchRoutes = () =>
  crudRoutes({
    entity: 'Branch',
    delegate: (db) => db.branch,
    schema: z.object({
      code: z.string().trim().min(1).max(20),
      name: nameSchema,
      nameEn: optionalText,
      location: optionalText,
      timezone: timezoneSchema.optional(),
      workStart: timeSchema.optional(),
      workEnd: timeSchema.optional(),
      offDays: offDaysSchema.optional(),
      isActive: z.boolean().optional(),
    }),
    read: 'org.read',
    write: 'org.write',
    include: { _count: { select: { departments: true } } },
    search: ['name', 'nameEn', 'code'],
    scope: (req) => (req.scope === 'branch' ? { id: req.user.branchId } : {}),
  });

/** Names only, so system admins can place users and devices without access to branch records. */
export const branchLookup = (router: Router) =>
  router.get('/branch-options', authorize('branches.lookup'), async (req, res) => {
    const where = req.scope === 'branch' ? { id: req.user.branchId! } : {};
    res.json({ data: await prisma.branch.findMany({ where, select: { id: true, name: true, nameEn: true }, orderBy: { name: 'asc' } }) });
  });

export const departmentRoutes = () =>
  crudRoutes({
    entity: 'Department',
    delegate: (db) => db.department,
    schema: z.object({ branchId: z.uuid(), name: nameSchema, nameEn: optionalText }),
    read: 'org.read',
    write: 'org.write',
    include: { branch: { select: { id: true, name: true, nameEn: true } } },
    search: ['name', 'nameEn'],
    query: z.object({ branchId: z.uuid().optional() }),
    filter: (q) => ({ branchId: q.branchId }),
    scope: (req) => (req.scope === 'branch' ? { branchId: req.user.branchId } : {}),
  });

export const positionRoutes = () =>
  crudRoutes({
    entity: 'Position',
    delegate: (db) => db.position,
    schema: z.object({ name: nameSchema, nameEn: optionalText, description: optionalText }),
    read: 'org.read',
    write: 'org.write',
    search: ['name', 'nameEn'],
  });

export const gradeRoutes = () =>
  crudRoutes({
    entity: 'Grade',
    delegate: (db) => db.grade,
    schema: z.object({
      name: z.string().trim().min(1).max(60),
      nameEn: optionalText,
      level: z.number().int().min(1).max(100),
      minSalary: moneySchema.nullish(),
      maxSalary: moneySchema.nullish(),
    }),
    read: 'org.read',
    write: 'org.write',
    orderBy: { level: 'asc' },
    search: ['name', 'nameEn'],
    check: (g) => {
      if (g.minSalary != null && g.maxSalary != null && Number(g.maxSalary) < Number(g.minSalary)) {
        throw badRequest('INVALID_SALARY_BAND', 'The maximum salary is below the minimum');
      }
    },
    // Salary bands are pay data, which branch managers may not see.
    present: (row, req) => (scopeFor(req.user.role, 'payroll.manage') ? row : { ...row, minSalary: undefined, maxSalary: undefined }),
  });
