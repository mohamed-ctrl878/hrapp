import { ComponentType, type Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { audit } from '../../lib/audit.js';
import { crudRoutes } from '../../lib/crud.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { idParam, paged, paginationSchema, toSkipTake } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { moneySchema, monthSchema, nameSchema, optionalText } from '../../lib/schemas.js';
import { findEmployee } from '../../lib/scope.js';
import { authorize } from '../../middleware/auth.js';
import { notify, usersWithRole } from '../notifications/service.js';
import { assertMonthsOpen } from './lock.js';
import { lockRun, processRun, runTotals } from './service.js';

const named = { select: { id: true, name: true, nameEn: true } } as const;
export const payslipInclude = {
  employee: { select: { id: true, code: true, name: true, nameEn: true, position: named, department: named } },
  branch: named,
  run: { select: { id: true, month: true, status: true } },
} satisfies Prisma.PayslipInclude;

const componentRoutes = () =>
  crudRoutes({
    entity: 'SalaryComponent',
    delegate: (db) => db.salaryComponent,
    schema: z.object({
      employeeId: z.uuid(), type: z.enum(ComponentType), name: nameSchema, nameEn: optionalText, amount: moneySchema.positive(), startMonth: monthSchema, endMonth: monthSchema.nullish(),
    }),
    read: 'payroll.manage',
    write: 'payroll.manage',
    orderBy: [{ type: 'asc' }, { createdAt: 'asc' }],
    query: z.object({ employeeId: z.uuid().optional() }),
    filter: (q) => ({ employeeId: q.employeeId }),
    check: (c) => {
      if (c.endMonth && c.endMonth < c.startMonth) throw badRequest('INVALID_RANGE', 'The last month is before the first');
    },
  });

export const payrollRoutes = () => {
  const router = Router();
  const manage = authorize('payroll.manage');

  router.use('/components', componentRoutes());

  router.get('/salaries/:employeeId', manage, async (req, res) => {
    const { id } = await findEmployee(req, idParam(req.params, 'employeeId'));
    const [employee, history] = await Promise.all([
      prisma.employee.findUniqueOrThrow({ where: { id }, include: { grade: true } }),
      prisma.employeeSalary.findMany({ where: { employeeId: id }, orderBy: { effectiveMonth: 'desc' } }),
    ]);
    const { grade } = employee;
    const latest = history[0]?.baseSalary;
    const outsideBand = Boolean(latest && grade && ((grade.minSalary && latest.lt(grade.minSalary)) || (grade.maxSalary && latest.gt(grade.maxSalary))));
    res.json({ data: { history, outsideBand, band: grade && { min: grade.minSalary, max: grade.maxSalary } } });
  });

  router.post('/salaries/:employeeId', manage, async (req, res) => {
    const { id } = await findEmployee(req, idParam(req.params, 'employeeId'));
    const body = z.object({ baseSalary: moneySchema.positive(), effectiveMonth: monthSchema }).parse(req.body);
    await assertMonthsOpen(body.effectiveMonth);
    const key = { employeeId_effectiveMonth: { employeeId: id, effectiveMonth: body.effectiveMonth } };
    const salary = await prisma.$transaction(async (tx) => {
      const before = await tx.employeeSalary.findUnique({ where: key });
      const after = await tx.employeeSalary.upsert({ where: key, create: { employeeId: id, ...body }, update: { baseSalary: body.baseSalary } });
      await audit(tx, req, { action: before ? 'UPDATE' : 'CREATE', entity: 'EmployeeSalary', entityId: id, before, after });
      return after;
    });
    res.status(201).json({ data: salary });
  });

  router.get('/runs', manage, async (req, res) => {
    const q = paginationSchema.parse(req.query);
    const [rows, total] = await Promise.all([prisma.payrollRun.findMany({ orderBy: { month: 'desc' }, ...toSkipTake(q) }), prisma.payrollRun.count()]);
    res.json(paged(await Promise.all(rows.map(async (r) => ({ ...r, totals: await runTotals(r.id) }))), total, q));
  });

  router.post('/runs', manage, async (req, res) => {
    const { month } = z.object({ month: monthSchema }).parse(req.body);
    const run = await prisma.$transaction(async (tx) => {
      const created = await tx.payrollRun.create({ data: { month } });
      await audit(tx, req, { action: 'CREATE', entity: 'PayrollRun', entityId: created.id, after: created });
      return created;
    });
    res.status(201).json({ data: run });
  });

  router.get('/runs/:id', manage, async (req, res) => {
    const run = await prisma.payrollRun.findUnique({ where: { id: idParam(req.params) } });
    if (!run) throw notFound('Payroll run');
    res.json({ data: { ...run, totals: await runTotals(run.id) } });
  });

  router.get('/runs/:id/payslips', manage, async (req, res) => {
    const q = paginationSchema.extend({ branchId: z.uuid().optional(), search: z.string().trim().optional() }).parse(req.query);
    const where: Prisma.PayslipWhereInput = {
      runId: idParam(req.params), branchId: q.branchId,
      ...(q.search && { employee: { OR: (['name', 'nameEn', 'code'] as const).map((f) => ({ [f]: { contains: q.search, mode: 'insensitive' as const } })) } }),
    };
    const [rows, total] = await Promise.all([
      prisma.payslip.findMany({ where, include: payslipInclude, orderBy: { employee: { name: 'asc' } }, ...toSkipTake(q) }),
      prisma.payslip.count({ where }),
    ]);
    res.json(paged(rows, total, q));
  });

  router.post('/runs/:id/process', manage, async (req, res) => {
    const result = await processRun(idParam(req.params));
    const totals = await runTotals(result.run.id);
    await audit(prisma, req, { action: 'PROCESS', entity: 'PayrollRun', entityId: result.run.id, after: { ...result.run, totals } });
    await notify(await usersWithRole('HR_MANAGER'), 'PAYROLL_PROCESSED', { runId: result.run.id, month: result.run.month.toISOString().slice(0, 7), employees: result.employees });
    res.json({ data: { ...result.run, totals, withoutSalary: result.withoutSalary } });
  });

  router.post('/runs/:id/lock', manage, async (req, res) => {
    const run = await lockRun(idParam(req.params), req.user.id);
    const totals = await runTotals(run.id);
    await audit(prisma, req, { action: 'LOCK', entity: 'PayrollRun', entityId: run.id, after: { ...run, totals } });
    const readers = await prisma.user.findMany({ where: { isActive: true, role: 'EMPLOYEE', employee: { payslips: { some: { runId: run.id } } } }, select: { id: true } });
    await notify(readers.map((u) => u.id), 'PAYSLIP_READY', { month: run.month.toISOString().slice(0, 7) });
    res.json({ data: { ...run, totals } });
  });

  router.delete('/runs/:id', manage, async (req, res) => {
    const id = idParam(req.params);
    await prisma.$transaction(async (tx) => {
      const run = await tx.payrollRun.findUnique({ where: { id } });
      if (!run) throw notFound('Payroll run');
      const { count } = await tx.payrollRun.deleteMany({ where: { id, status: { not: 'LOCKED' } } });
      if (!count) throw conflict('RUN_LOCKED', 'This payroll is locked');
      await audit(tx, req, { action: 'DELETE', entity: 'PayrollRun', entityId: id, before: run });
    });
    res.status(204).end();
  });

  /** Employees see their payslips once the month is locked. */
  router.get('/payslips/:employeeId', authorize('payslips.read'), async (req, res) => {
    const { id } = await findEmployee(req, idParam(req.params, 'employeeId'));
    const where: Prisma.PayslipWhereInput = { employeeId: id, ...(req.scope === 'self' && { run: { status: 'LOCKED' } }) };
    res.json({ data: await prisma.payslip.findMany({ where, include: payslipInclude, orderBy: { run: { month: 'desc' } } }) });
  });

  return router;
};
