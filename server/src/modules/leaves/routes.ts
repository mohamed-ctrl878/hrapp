import { type Prisma, RequestStatus } from '@prisma/client';
import { type Request, Router } from 'express';
import { z } from 'zod';
import { assertDecision, decision } from '../../lib/approvals.js';
import { audit } from '../../lib/audit.js';
import { crudRoutes } from '../../lib/crud.js';
import { assertRange, isoDate } from '../../lib/dates.js';
import { badRequest, conflict, forbidden } from '../../lib/errors.js';
import { idParam, paged, paginationSchema, toSkipTake } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { dateSchema, nameSchema, optionalText, timeSchema } from '../../lib/schemas.js';
import { employeeScope, findEmployee } from '../../lib/scope.js';
import { authorize } from '../../middleware/auth.js';
import { recomputeWhere } from '../attendance/service.js';
import { approversFor, notify, userOfEmployee } from '../notifications/service.js';
import { assertMonthsOpen } from '../payroll/lock.js';
import { assertBalance, balancesOf, countWorkDays, lockEmployee, useBalance } from './service.js';

const named = { select: { id: true, name: true, nameEn: true } } as const;
const employeeSelect = { select: { id: true, code: true, name: true, nameEn: true, branchId: true, branch: named } } as const;
const leaveInclude = { employee: employeeSelect, leaveType: { select: { id: true, name: true, nameEn: true, isPaid: true } } } satisfies Prisma.LeaveRequestInclude;
const permissionInclude = { employee: employeeSelect } satisfies Prisma.PermissionRequestInclude;

const listQuery = paginationSchema.extend({
  status: z.enum(RequestStatus).optional(), employeeId: z.uuid().optional(), branchId: z.uuid().optional(), from: dateSchema.optional(), to: dateSchema.optional(),
});
const noteSchema = z.object({ note: optionalText });

/** HR may file a request for anyone. Everyone else files their own. */
const requester = async (req: Request, employeeId: string | null | undefined) => {
  if (req.scope !== 'all' && employeeId && employeeId !== req.user.employeeId) throw forbidden('OWN_REQUESTS_ONLY', 'You can only file your own requests');
  const id = req.scope === 'all' ? employeeId : req.user.employeeId;
  if (!id) throw badRequest('EMPLOYEE_REQUIRED', 'Choose an employee');
  const employee = await findEmployee(req, id);
  if (employee.status === 'TERMINATED') throw conflict('ALREADY_TERMINATED', 'This employee has already left');
  return employee;
};

export const leaveTypeRoutes = () =>
  crudRoutes({
    entity: 'LeaveType',
    delegate: (db) => db.leaveType,
    schema: z.object({ name: nameSchema, nameEn: optionalText, annualDays: z.number().int().min(0).max(365).nullish(), isPaid: z.boolean().optional(), isActive: z.boolean().optional() }),
    read: 'leaves.read',
    write: 'leaves.configure',
  });

export const leaveBalanceRoutes = () => {
  const router = Router();
  const yearSchema = z.coerce.number().int().min(2000).max(2100);

  router.get('/:employeeId', authorize('leaves.read'), async (req, res) => {
    const { id } = await findEmployee(req, idParam(req.params, 'employeeId'));
    const { year } = z.object({ year: yearSchema.default(new Date().getUTCFullYear()) }).parse(req.query);
    res.json({ data: await balancesOf(id, year) });
  });

  /** Sets one employee's yearly allowance, for carry-over or seniority. */
  router.put('/:employeeId', authorize('leaves.configure'), async (req, res) => {
    const { id } = await findEmployee(req, idParam(req.params, 'employeeId'));
    const body = z.object({ leaveTypeId: z.uuid(), year: yearSchema, entitled: z.number().int().min(0).max(365) }).parse(req.body);
    const key = { employeeId: id, leaveTypeId: body.leaveTypeId, year: body.year };
    await prisma.$transaction(async (tx) => {
      const before = await tx.leaveBalance.findUnique({ where: { employeeId_leaveTypeId_year: key } });
      const after = await tx.leaveBalance.upsert({ where: { employeeId_leaveTypeId_year: key }, create: { ...key, entitled: body.entitled }, update: { entitled: body.entitled } });
      await audit(tx, req, { action: 'SET_BALANCE', entity: 'LeaveBalance', entityId: after.id, before, after });
    });
    res.json({ data: await balancesOf(id, body.year) });
  });
  return router;
};

export const leaveRoutes = () => {
  const router = Router();

  router.get('/', authorize('leaves.read'), async (req, res) => {
    const q = listQuery.parse(req.query);
    const where: Prisma.LeaveRequestWhereInput = {
      status: q.status, employeeId: q.employeeId, employee: { AND: [employeeScope(req), { branchId: q.branchId }] },
      endDate: { gte: q.from }, startDate: { lte: q.to },
    };
    const [rows, total] = await Promise.all([
      prisma.leaveRequest.findMany({ where, include: leaveInclude, orderBy: { createdAt: 'desc' }, ...toSkipTake(q) }),
      prisma.leaveRequest.count({ where }),
    ]);
    res.json(paged(rows, total, q));
  });

  router.post('/', authorize('leaves.request'), async (req, res) => {
    const body = z.object({ employeeId: z.uuid().nullish(), leaveTypeId: z.uuid(), startDate: dateSchema, endDate: dateSchema, reason: optionalText }).parse(req.body);
    const employee = await requester(req, body.employeeId);
    assertRange(body.startDate, body.endDate);
    const year = body.startDate.getUTCFullYear();
    if (year !== body.endDate.getUTCFullYear()) throw badRequest('SPANS_TWO_YEARS', 'File one request for each year, because balances are yearly');
    const type = await prisma.leaveType.findUnique({ where: { id: body.leaveTypeId } });
    if (!type?.isActive) throw badRequest('LEAVE_TYPE_UNAVAILABLE', 'This leave type is not available');
    const days = await countWorkDays(employee.id, body.startDate, body.endDate);
    if (days === 0) throw badRequest('NO_WORK_DAYS', 'These dates are already days off');

    const leave = await prisma.$transaction(async (tx) => {
      await lockEmployee(tx, employee.id);
      const overlapping = await tx.leaveRequest.count({
        where: { employeeId: employee.id, status: { in: ['PENDING', 'APPROVED'] }, startDate: { lte: body.endDate }, endDate: { gte: body.startDate } },
      });
      if (overlapping) throw conflict('LEAVE_OVERLAP', 'Another request covers some of these dates');
      await assertBalance(tx, employee.id, type.id, year, days);
      const created = await tx.leaveRequest.create({ data: { ...body, employeeId: employee.id, days, requestedById: req.user.id }, include: leaveInclude });
      await audit(tx, req, { action: 'CREATE', entity: 'LeaveRequest', entityId: created.id, after: created });
      return created;
    });
    const recipients = (await approversFor(employee.branchId)).filter((id) => id !== req.user.id);
    await notify(recipients, 'LEAVE_REQUESTED', { requestId: leave.id, employee: employee.name, from: isoDate(body.startDate), to: isoDate(body.endDate) });
    res.status(201).json({ data: leave });
  });

  const decide = async (req: Request, next: 'APPROVED' | 'REJECTED' | 'CANCELLED') => {
    const id = idParam(req.params);
    const { note } = noteSchema.parse(req.body ?? {});
    const find = (db: Prisma.TransactionClient) => db.leaveRequest.findFirst({ where: { id, employee: employeeScope(req) }, include: leaveInclude });
    const { before, after } = await prisma.$transaction(async (tx) => {
      const first = await find(tx);
      if (first) await lockEmployee(tx, first.employeeId);
      const row = await find(tx); // read again: another decision may have finished while waiting
      assertDecision(req, row, next, 'Leave request');
      if (next === 'APPROVED' || row.status === 'APPROVED') await assertMonthsOpen(row.startDate, row.endDate);
      if (next === 'APPROVED') {
        await assertBalance(tx, row.employeeId, row.leaveTypeId, row.startDate.getUTCFullYear(), row.days);
        await useBalance(tx, row, row.days);
      }
      if (next === 'CANCELLED' && row.status === 'APPROVED') await useBalance(tx, row, -row.days);
      const updated = await tx.leaveRequest.update({ where: { id }, data: decision(req, next, note), include: leaveInclude });
      await audit(tx, req, { action: next, entity: 'LeaveRequest', entityId: id, before: row, after: updated });
      return { before: row, after: updated };
    });
    if (before.status === 'APPROVED' || next === 'APPROVED') await recomputeWhere({ id: after.employeeId }, after.startDate, after.endDate);
    const recipients = (await userOfEmployee(after.employeeId)).filter((u) => u !== req.user.id);
    await notify(recipients, `LEAVE_${next}`, { requestId: id, from: isoDate(after.startDate), to: isoDate(after.endDate) });
    return after;
  };
  router.post('/:id/approve', authorize('leaves.approve'), async (req, res) => void res.json({ data: await decide(req, 'APPROVED') }));
  router.post('/:id/reject', authorize('leaves.approve'), async (req, res) => void res.json({ data: await decide(req, 'REJECTED') }));
  router.post('/:id/cancel', authorize('leaves.read'), async (req, res) => void res.json({ data: await decide(req, 'CANCELLED') }));
  return router;
};

const MAX_PERMISSION_MINUTES = 240;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

export const permissionRoutes = () => {
  const router = Router();

  router.get('/', authorize('leaves.read'), async (req, res) => {
    const q = listQuery.parse(req.query);
    const where: Prisma.PermissionRequestWhereInput = {
      status: q.status, employeeId: q.employeeId, employee: { AND: [employeeScope(req), { branchId: q.branchId }] }, date: { gte: q.from, lte: q.to },
    };
    const [rows, total] = await Promise.all([
      prisma.permissionRequest.findMany({ where, include: permissionInclude, orderBy: { createdAt: 'desc' }, ...toSkipTake(q) }),
      prisma.permissionRequest.count({ where }),
    ]);
    res.json(paged(rows, total, q));
  });

  router.post('/', authorize('leaves.request'), async (req, res) => {
    const body = z.object({ employeeId: z.uuid().nullish(), date: dateSchema, fromTime: timeSchema, toTime: timeSchema, reason: optionalText }).parse(req.body);
    const employee = await requester(req, body.employeeId);
    const length = (minutes(body.toTime) - minutes(body.fromTime) + 1440) % 1440;
    if (length === 0 || length > MAX_PERMISSION_MINUTES) throw badRequest('PERMISSION_LENGTH', 'A permission lasts up to 4 hours. Use a leave for longer.');
    const row = await prisma.$transaction(async (tx) => {
      await lockEmployee(tx, employee.id);
      const same = await tx.permissionRequest.findMany({ where: { employeeId: employee.id, date: body.date, status: { in: ['PENDING', 'APPROVED'] } } });
      if (same.some((p) => p.fromTime < body.toTime && body.fromTime < p.toTime)) throw conflict('PERMISSION_OVERLAP', 'Another permission covers this time');
      const created = await tx.permissionRequest.create({ data: { ...body, employeeId: employee.id, requestedById: req.user.id }, include: permissionInclude });
      await audit(tx, req, { action: 'CREATE', entity: 'PermissionRequest', entityId: created.id, after: created });
      return created;
    });
    const recipients = (await approversFor(employee.branchId)).filter((id) => id !== req.user.id);
    await notify(recipients, 'PERMISSION_REQUESTED', { requestId: row.id, employee: employee.name, date: isoDate(body.date), from: body.fromTime, to: body.toTime });
    res.status(201).json({ data: row });
  });

  const decide = async (req: Request, next: 'APPROVED' | 'REJECTED' | 'CANCELLED') => {
    const id = idParam(req.params);
    const { note } = noteSchema.parse(req.body ?? {});
    const find = (db: Prisma.TransactionClient) => db.permissionRequest.findFirst({ where: { id, employee: employeeScope(req) }, include: permissionInclude });
    const { before, after } = await prisma.$transaction(async (tx) => {
      const first = await find(tx);
      if (first) await lockEmployee(tx, first.employeeId);
      const row = await find(tx);
      assertDecision(req, row, next, 'Permission request');
      if (next === 'APPROVED' || row.status === 'APPROVED') await assertMonthsOpen(row.date);
      const updated = await tx.permissionRequest.update({ where: { id }, data: decision(req, next, note), include: permissionInclude });
      await audit(tx, req, { action: next, entity: 'PermissionRequest', entityId: id, before: row, after: updated });
      return { before: row, after: updated };
    });
    if (before.status === 'APPROVED' || next === 'APPROVED') await recomputeWhere({ id: after.employeeId }, after.date, after.date);
    const recipients = (await userOfEmployee(after.employeeId)).filter((u) => u !== req.user.id);
    await notify(recipients, `PERMISSION_${next}`, { requestId: id, date: isoDate(after.date) });
    return after;
  };
  router.post('/:id/approve', authorize('leaves.approve'), async (req, res) => void res.json({ data: await decide(req, 'APPROVED') }));
  router.post('/:id/reject', authorize('leaves.approve'), async (req, res) => void res.json({ data: await decide(req, 'REJECTED') }));
  router.post('/:id/cancel', authorize('leaves.read'), async (req, res) => void res.json({ data: await decide(req, 'CANCELLED') }));
  return router;
};
