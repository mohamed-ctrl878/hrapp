import type { Holiday, Prisma, ScheduleAssignment } from '@prisma/client';
import { type Request, Router } from 'express';
import { z } from 'zod';
import { config } from '../../config.js';
import { audit } from '../../lib/audit.js';
import { crudRoutes } from '../../lib/crud.js';
import { addDays, assertRange, eachDay, isoDate, todayIn } from '../../lib/dates.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { idParam, paged, paginationSchema, toSkipTake } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { dateSchema, nameSchema, offDaysSchema, optionalText, timeSchema } from '../../lib/schemas.js';
import { assertBranch, findEmployee } from '../../lib/scope.js';
import { authorize } from '../../middleware/auth.js';
import { recomputeWhere } from '../attendance/service.js';
import { loadPlanner } from './plan.js';

const named = { select: { id: true, name: true, nameEn: true } } as const;

/** Managers see shared records and their branch's own, but may change only their branch's. */
const sharedOrOwn = (req: Request) => {
  if (req.scope === 'all') return {};
  if (req.scope === 'self') return { id: { in: [] } };
  return req.method === 'GET' ? { OR: [{ branchId: null }, { branchId: req.user.branchId }] } : { branchId: req.user.branchId };
};
const assertOwnBranch = (req: Request, branchId: string | null | undefined) => {
  if (req.scope !== 'all') assertBranch(req, branchId ?? '');
};

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

export const shiftRoutes = () =>
  crudRoutes({
    entity: 'Shift',
    delegate: (db) => db.shift,
    schema: z.object({
      branchId: z.uuid().nullish(),
      name: nameSchema,
      nameEn: optionalText,
      startTime: timeSchema,
      endTime: timeSchema,
      graceMinutes: z.number().int().min(0).max(240).optional(),
      breakMinutes: z.number().int().min(0).max(480).optional(),
    }),
    read: 'shifts.read',
    write: 'shifts.write',
    include: { branch: named },
    orderBy: { startTime: 'asc' },
    scope: sharedOrOwn,
    check: async (s, req, before) => {
      assertOwnBranch(req, s.branchId);
      // Recalculating an old day reads the shift again, so changing its rules would rewrite history.
      const changed = before && (['startTime', 'endTime', 'graceMinutes', 'breakMinutes'] as const).some((k) => s[k] !== before[k]);
      if (changed && (await prisma.attendanceDay.count({ where: { shiftId: before.id } }))) {
        throw conflict('SHIFT_IN_USE', 'This shift already has attendance. Create a new shift and assign it instead.');
      }
      const length = (minutes(s.endTime) - minutes(s.startTime) + 1440) % 1440;
      if (length === 0) throw badRequest('SHIFT_EMPTY', 'The shift starts and ends at the same time');
      if ((s.breakMinutes ?? 0) >= length) throw badRequest('BREAK_TOO_LONG', 'The break is as long as the shift');
    },
  });

export const holidayRoutes = () =>
  crudRoutes({
    entity: 'Holiday',
    delegate: (db) => db.holiday,
    schema: z.object({ branchId: z.uuid().nullish(), name: nameSchema, nameEn: optionalText, startDate: dateSchema, endDate: dateSchema }),
    read: 'shifts.read',
    write: 'shifts.write',
    include: { branch: named },
    orderBy: { startDate: 'desc' },
    scope: sharedOrOwn,
    check: (h, req) => {
      assertOwnBranch(req, h.branchId);
      assertRange(h.startDate, h.endDate, 60);
    },
    after: async (before, after) => {
      for (const h of [before, after] as (Holiday | null)[]) {
        if (h) await recomputeWhere(h.branchId ? { branchId: h.branchId } : {}, h.startDate, h.endDate);
      }
    },
  });

const assignSchema = z
  .object({
    employeeId: z.uuid().nullish(),
    departmentId: z.uuid().nullish(),
    startDate: dateSchema,
    endDate: dateSchema.nullish(),
    /** Left out: the branch's weekly days off. */
    offDays: offDaysSchema.optional(),
    /** One step is a fixed shift; several rotate. A null shift means rest days. */
    steps: z.array(z.object({ shiftId: z.uuid().nullable(), days: z.number().int().min(1).max(366) })).min(1).max(12),
  })
  .refine((a) => Boolean(a.employeeId) !== Boolean(a.departmentId), { message: 'Choose an employee or a department', path: ['employeeId'] })
  .refine((a) => a.steps.some((s) => s.shiftId), { message: 'At least one step needs a shift', path: ['steps'] });

const include = {
  employee: { select: { id: true, code: true, name: true, nameEn: true } },
  department: { select: { id: true, name: true, nameEn: true, branch: named } },
  steps: { orderBy: { order: 'asc' }, include: { shift: { select: { id: true, name: true, nameEn: true, startTime: true, endTime: true } } } },
} satisfies Prisma.ScheduleAssignmentInclude;

const assignmentScope = (req: Request): Prisma.ScheduleAssignmentWhereInput =>
  req.scope === 'all'
    ? {}
    : req.scope === 'branch'
      ? { OR: [{ employee: { branchId: req.user.branchId! } }, { department: { branchId: req.user.branchId! } }] }
      : { employeeId: req.user.employeeId! };

/** Brings recent attendance in line with a schedule change. Older days stay as they were calculated. */
const recomputeAssignment = (a: Pick<ScheduleAssignment, 'employeeId' | 'departmentId' | 'startDate' | 'endDate'>) => {
  const today = addDays(todayIn(config.DEFAULT_TIMEZONE), 1);
  const earliest = addDays(today, -62);
  const where = a.employeeId ? { id: a.employeeId } : { departmentId: a.departmentId };
  return recomputeWhere(where, a.startDate > earliest ? a.startDate : earliest, a.endDate && a.endDate < today ? a.endDate : today);
};

export const scheduleRoutes = () => {
  const router = Router();

  router.get('/', authorize('shifts.read'), async (req, res) => {
    const q = paginationSchema.extend({ employeeId: z.uuid().optional(), departmentId: z.uuid().optional() }).parse(req.query);
    const where = { AND: [assignmentScope(req), { employeeId: q.employeeId, departmentId: q.departmentId }] };
    const [rows, total] = await Promise.all([
      prisma.scheduleAssignment.findMany({ where, include, orderBy: { startDate: 'desc' }, ...toSkipTake(q) }),
      prisma.scheduleAssignment.count({ where }),
    ]);
    res.json(paged(rows, total, q));
  });

  router.post('/assign', authorize('shifts.write'), async (req, res) => {
    const { steps, offDays, ...data } = assignSchema.parse(req.body);
    if (data.endDate) assertRange(data.startDate, data.endDate, 3660);
    const branchId = data.employeeId
      ? (await findEmployee(req, data.employeeId)).branchId
      : (await prisma.department.findUnique({ where: { id: data.departmentId! } }))?.branchId;
    if (!branchId) throw notFound('Department');
    assertBranch(req, branchId);
    const ids = [...new Set(steps.flatMap((s) => s.shiftId ?? []))];
    const usable = await prisma.shift.count({ where: { id: { in: ids }, OR: [{ branchId: null }, { branchId }] } });
    if (usable !== ids.length) throw badRequest('SHIFT_NOT_AVAILABLE', 'A shift does not exist or belongs to another branch');
    const branch = await prisma.branch.findUniqueOrThrow({ where: { id: branchId } });
    const assignment = await prisma.$transaction(async (tx) => {
      const created = await tx.scheduleAssignment.create({
        data: { ...data, offDays: offDays ?? branch.offDays, steps: { create: steps.map((s, order) => ({ ...s, order })) } },
        include,
      });
      await audit(tx, req, { action: 'CREATE', entity: 'ScheduleAssignment', entityId: created.id, after: created });
      return created;
    });
    await recomputeAssignment(assignment);
    res.status(201).json({ data: assignment });
  });

  router.delete('/:id', authorize('shifts.write'), async (req, res) => {
    const before = await prisma.scheduleAssignment.findFirst({ where: { AND: [{ id: idParam(req.params) }, assignmentScope(req)] }, include });
    if (!before) throw notFound('Assignment');
    await prisma.$transaction(async (tx) => {
      await tx.scheduleAssignment.delete({ where: { id: before.id } });
      await audit(tx, req, { action: 'DELETE', entity: 'ScheduleAssignment', entityId: before.id, before });
    });
    await recomputeAssignment(before);
    res.status(204).end();
  });

  /** The resolved day-by-day plan, after holidays, rotation, and precedence. */
  router.get('/plan/:employeeId', authorize('shifts.read'), async (req, res) => {
    const { id } = await findEmployee(req, idParam(req.params, 'employeeId'));
    const employee = await prisma.employee.findUniqueOrThrow({ where: { id }, include: { branch: true } });
    const q = z.object({ from: dateSchema.optional(), to: dateSchema.optional() }).parse(req.query);
    const from = q.from ?? todayIn(employee.branch.timezone);
    const to = q.to ?? addDays(from, 13);
    assertRange(from, to, 62);
    const plan = await loadPlanner([employee], from, to);
    res.json({ data: eachDay(from, to).map((d) => ({ date: isoDate(d), ...plan(employee, d) })) });
  });

  return router;
};
