import { AttendanceStatus, type Prisma } from '@prisma/client';
import { type Request, Router } from 'express';
import { z } from 'zod';
import { config } from '../../config.js';
import { audit } from '../../lib/audit.js';
import { addDays, assertRange, isoDate, todayIn } from '../../lib/dates.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { idParam, paged, paginationSchema, toSkipTake } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { dateSchema, timeSchema } from '../../lib/schemas.js';
import { employeeScope, findEmployee } from '../../lib/scope.js';
import { authorize } from '../../middleware/auth.js';
import { assertMonthsOpen } from '../payroll/lock.js';
import { loadPlanner } from '../schedules/plan.js';
import { shiftInterval } from './engine.js';
import { recomputePunches, recomputeWhere, totals } from './service.js';

const named = { select: { id: true, name: true, nameEn: true } } as const;
export const dayInclude = {
  employee: { select: { id: true, code: true, name: true, nameEn: true, branch: { select: { id: true, name: true, nameEn: true, timezone: true } }, department: named } },
  shift: named,
} satisfies Prisma.AttendanceDayInclude;

const rangeSchema = z.object({ from: dateSchema.optional(), to: dateSchema.optional() });
/** Defaults to today. */
const parseRange = (query: unknown) => {
  const q = rangeSchema.parse(query);
  const from = q.from ?? q.to ?? todayIn(config.DEFAULT_TIMEZONE);
  const to = q.to ?? (q.from ? todayIn(config.DEFAULT_TIMEZONE) : from);
  assertRange(from, to);
  return { from, to };
};

/** GET /employees/:id/attendance — one employee's days and totals. */
export const employeeAttendanceRoute = (router: Router) =>
  router.get('/employees/:id/attendance', authorize('attendance.read'), async (req, res) => {
    const { id } = await findEmployee(req, idParam(req.params));
    const q = rangeSchema.parse(req.query);
    const to = q.to ?? todayIn(config.DEFAULT_TIMEZONE);
    const from = q.from ?? addDays(to, 1 - to.getUTCDate());
    assertRange(from, to);
    const where = { employeeId: id, date: { gte: from, lte: to } };
    const [days, summary] = await Promise.all([prisma.attendanceDay.findMany({ where, include: dayInclude, orderBy: { date: 'desc' } }), totals(where)]);
    res.json({ data: { from: isoDate(from), to: isoDate(to), totals: summary, days } });
  });

const manualSchema = z
  .object({ employeeId: z.uuid(), date: dateSchema, checkIn: timeSchema.nullish(), checkOut: timeSchema.nullish(), reason: z.string().trim().min(3).max(500) })
  .refine((m) => m.checkIn || m.checkOut, { message: 'Enter a check-in or a check-out', path: ['checkIn'] });

export const attendanceRoutes = () => {
  const router = Router();
  const inScope = (req: Request, branchId?: string): Prisma.EmployeeWhereInput => ({ AND: [employeeScope(req), { branchId }] });

  router.get('/', authorize('attendance.read'), async (req, res) => {
    const q = paginationSchema.extend({ branchId: z.uuid().optional(), employeeId: z.uuid().optional(), status: z.enum(AttendanceStatus).optional() }).parse(req.query);
    const { from, to } = parseRange(req.query);
    const where: Prisma.AttendanceDayWhereInput = { date: { gte: from, lte: to }, status: q.status, employeeId: q.employeeId, employee: inScope(req, q.branchId) };
    const [rows, total] = await Promise.all([
      prisma.attendanceDay.findMany({ where, include: dayInclude, orderBy: [{ date: 'desc' }, { employee: { name: 'asc' } }], ...toSkipTake(q) }),
      prisma.attendanceDay.count({ where }),
    ]);
    res.json(paged(rows, total, q));
  });

  router.get('/daily-summary', authorize('attendance.read'), async (req, res) => {
    const q = z.object({ date: dateSchema.optional(), branchId: z.uuid().optional() }).parse(req.query);
    const date = q.date ?? todayIn(config.DEFAULT_TIMEZONE);
    res.json({ data: { date: isoDate(date), ...(await totals({ date, employee: inScope(req, q.branchId) })) } });
  });

  /** The raw punches behind one day, with who entered the manual ones and why. */
  router.get('/punches', authorize('attendance.read'), async (req, res) => {
    const q = z.object({ employeeId: z.uuid(), date: dateSchema }).parse(req.query);
    const { id } = await findEmployee(req, q.employeeId);
    res.json({
      data: await prisma.attendancePunch.findMany({
        where: { employeeId: id, timestamp: { gte: addDays(q.date, -1), lt: addDays(q.date, 2) } },
        orderBy: { timestamp: 'asc' },
      }),
    });
  });

  router.post('/manual', authorize('attendance.write'), async (req, res) => {
    const body = manualSchema.parse(req.body);
    const { id } = await findEmployee(req, body.employeeId);
    const employee = await prisma.employee.findUniqueOrThrow({ where: { id }, include: { branch: true } });
    if (id === req.user.employeeId) throw badRequest('OWN_ATTENDANCE', 'You cannot correct your own attendance');
    await assertMonthsOpen(body.date);
    const plan = (await loadPlanner([employee], body.date, body.date))(employee, body.date);
    // A check-out at 06:00 belongs to the next morning when the day's shift crosses midnight.
    const start = body.checkIn ?? (plan.type === 'WORK' && plan.shift.endTime <= plan.shift.startTime ? plan.shift.startTime : '00:00');
    const zone = employee.branch.timezone;
    const times = [
      ...(body.checkIn ? [shiftInterval(body.date, { startTime: body.checkIn, endTime: '00:00' }, zone).start] : []),
      ...(body.checkOut ? [shiftInterval(body.date, { startTime: start, endTime: body.checkOut }, zone).end] : []),
    ];
    if (times.some((t) => t > new Date())) throw badRequest('FUTURE_PUNCH', 'The time has not come yet');
    const punches = await prisma.$transaction(async (tx) => {
      const created = [];
      for (const timestamp of times) {
        created.push(await tx.attendancePunch.create({ data: { employeeId: id, timestamp, source: 'MANUAL', reason: body.reason, createdById: req.user.id } }));
      }
      await audit(tx, req, { action: 'MANUAL_PUNCH', entity: 'Attendance', entityId: id, after: { ...body, date: isoDate(body.date), punches: created } });
      return created;
    });
    await recomputePunches(punches);
    res.status(201).json({ data: punches });
  });

  const editablePunch = async (req: Request) => {
    const punch = await prisma.attendancePunch.findFirst({ where: { id: idParam(req.params), employee: employeeScope(req) } });
    if (!punch) throw notFound('Punch');
    if (punch.employeeId === req.user.employeeId) throw badRequest('OWN_ATTENDANCE', 'You cannot correct your own attendance');
    await assertMonthsOpen(punch.timestamp);
    return punch;
  };

  /** Leaves a mistaken punch out of the calculation, or takes it back in. The record is never lost. */
  const setExcluded = async (req: Request, excludeReason: string | null) => {
    const before = await editablePunch(req);
    const after = await prisma.$transaction(async (tx) => {
      const row = await tx.attendancePunch.update({
        where: { id: before.id },
        data: excludeReason ? { excludedAt: new Date(), excludedById: req.user.id, excludeReason } : { excludedAt: null, excludedById: null, excludeReason: null },
      });
      await audit(tx, req, { action: excludeReason ? 'EXCLUDE_PUNCH' : 'RESTORE_PUNCH', entity: 'Attendance', entityId: before.employeeId, before, after: row });
      return row;
    });
    await recomputePunches([after]);
    return after;
  };

  router.post('/punches/:id/exclude', authorize('attendance.write'), async (req, res) => {
    const { reason } = z.object({ reason: z.string().trim().min(3).max(500) }).parse(req.body);
    res.json({ data: await setExcluded(req, reason) });
  });

  router.post('/punches/:id/restore', authorize('attendance.write'), async (req, res) => {
    res.json({ data: await setExcluded(req, null) });
  });

  /** Only manual entries can be removed. Device records are evidence. */
  router.delete('/punches/:id', authorize('attendance.write'), async (req, res) => {
    const punch = await editablePunch(req);
    if (punch.source !== 'MANUAL') throw conflict('DEVICE_PUNCH', 'Device records cannot be deleted');
    await prisma.$transaction(async (tx) => {
      await tx.attendancePunch.delete({ where: { id: punch.id } });
      await audit(tx, req, { action: 'DELETE_PUNCH', entity: 'Attendance', entityId: punch.employeeId, before: punch });
    });
    await recomputePunches([punch]);
    res.status(204).end();
  });

  router.post('/recalculate', authorize('attendance.write'), async (req, res) => {
    const q = z.object({ from: dateSchema, to: dateSchema, branchId: z.uuid().nullish() }).parse(req.body);
    assertRange(q.from, q.to, 62);
    await assertMonthsOpen(q.from, q.to);
    await recomputeWhere(inScope(req, q.branchId ?? undefined), q.from, q.to);
    await audit(prisma, req, { action: 'RECALCULATE', entity: 'Attendance', after: { from: isoDate(q.from), to: isoDate(q.to), branchId: q.branchId } });
    res.json({ data: { from: isoDate(q.from), to: isoDate(q.to) } });
  });

  return router;
};
