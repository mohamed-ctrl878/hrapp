import type { Prisma } from '@prisma/client';
import { addDays, eachDay } from '../../lib/dates.js';
import { prisma } from '../../lib/prisma.js';
import { isLocked, lockedMonths } from '../payroll/lock.js';
import { loadPlanner } from '../schedules/plan.js';
import { getSettings } from '../settings/service.js';
import { boundary, computeDay, permissionInterval } from './engine.js';

const CHUNK = 200;

/** Rebuilds attendance days from punches and schedules. Safe to repeat: the result replaces the old one. */
export const recomputeWhere = async (where: Prisma.EmployeeWhereInput, from: Date, to: Date, now = new Date()) => {
  const last = new Date(Math.min(to.getTime(), addDays(now, 1).getTime()));
  if (from > last) return;
  // Attendance behind a locked payroll stays exactly as it was paid.
  const locked = await lockedMonths();
  const dates = eachDay(from, last).filter((d) => !isLocked(locked, d));
  if (dates.length === 0) return;
  const settings = await getSettings();
  const employees = await prisma.employee.findMany({ where, include: { branch: true }, orderBy: { id: 'asc' } });

  for (let i = 0; i < employees.length; i += CHUNK) {
    const chunk = employees.slice(i, i + CHUNK);
    const ids = chunk.map((e) => e.id);
    await prisma.$transaction(
      async (tx) => {
        // Two recalculations of the same day must not interleave, or the older one could win.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(7201)`;
        const approved = { employeeId: { in: ids }, status: 'APPROVED' as const };
        const [planOf, punches, leaves, permissions] = await Promise.all([
          loadPlanner(chunk, addDays(from, -1), addDays(last, 1)),
          tx.attendancePunch.findMany({
            where: { employeeId: { in: ids }, excludedAt: null, timestamp: { gte: addDays(from, -2), lt: addDays(last, 3) } },
            orderBy: { timestamp: 'asc' },
            select: { employeeId: true, timestamp: true },
          }),
          tx.leaveRequest.findMany({ where: { ...approved, startDate: { lte: last }, endDate: { gte: from } }, include: { leaveType: true } }),
          tx.permissionRequest.findMany({ where: { ...approved, date: { gte: from, lte: last } } }),
        ]);
        const byEmployee = new Map<string, Date[]>();
        for (const p of punches) {
          if (!p.employeeId) continue;
          const list = byEmployee.get(p.employeeId);
          if (list) list.push(p.timestamp);
          else byEmployee.set(p.employeeId, [p.timestamp]);
        }

        const rows: Prisma.AttendanceDayCreateManyInput[] = [];
        for (const e of chunk) {
          const zone = e.branch.timezone;
          for (const date of dates) {
            if (date < e.hireDate || (e.terminationDate && date > e.terminationDate)) continue;
            const plan = planOf(e, date);
            const opens = boundary(addDays(date, -1), planOf(e, addDays(date, -1)), plan, zone);
            const closes = boundary(date, plan, planOf(e, addDays(date, 1)), zone);
            const leave = leaves.find((l) => l.employeeId === e.id && l.startDate <= date && date <= l.endDate);
            const result = computeDay({
              date, zone, plan, now,
              punches: (byEmployee.get(e.id) ?? []).filter((t) => t >= opens && t < closes),
              leave: leave && { paid: leave.leaveType.isPaid },
              permissions: permissions
                .filter((p) => p.employeeId === e.id && p.date.getTime() === date.getTime())
                .map((p) => permissionInterval(date, p, plan, zone)),
              duplicateMinutes: settings.duplicatePunchMinutes,
              overtimeThreshold: settings.overtimeThresholdMinutes,
            });
            if (result) rows.push({ employeeId: e.id, date, ...result });
          }
        }
        await tx.attendanceDay.deleteMany({ where: { employeeId: { in: ids }, date: { in: dates } } });
        await tx.attendanceDay.createMany({ data: rows });
      },
      { timeout: 60_000, maxWait: 30_000 },
    );
  }
};

/** Recalculates the days that a set of punches can affect. */
export const recomputePunches = async (punches: { employeeId: string | null; timestamp: Date }[]) => {
  const ranges = new Map<string, { from: number; to: number }>();
  for (const p of punches) {
    if (!p.employeeId) continue;
    const t = p.timestamp.getTime();
    const r = ranges.get(p.employeeId);
    ranges.set(p.employeeId, { from: Math.min(r?.from ?? t, t), to: Math.max(r?.to ?? t, t) });
  }
  const midnight = (t: number) => new Date(new Date(t).toISOString().slice(0, 10));
  // One day either side covers night shifts and time zones.
  const groups = new Map<string, { ids: string[]; from: Date; to: Date }>();
  for (const [id, r] of ranges) {
    const from = addDays(midnight(r.from), -1);
    const to = addDays(midnight(r.to), 1);
    const key = `${from.getTime()}-${to.getTime()}`;
    const group = groups.get(key);
    if (group) group.ids.push(id);
    else groups.set(key, { ids: [id], from, to });
  }
  for (const g of groups.values()) await recomputeWhere({ id: { in: g.ids } }, g.from, g.to);
};

export const totals = async (where: Prisma.AttendanceDayWhereInput) => {
  const [statuses, sums] = await Promise.all([
    prisma.attendanceDay.groupBy({ by: ['status'], where, _count: true }),
    prisma.attendanceDay.aggregate({ where, _sum: { workedMinutes: true, lateMinutes: true, earlyLeaveMinutes: true, overtimeMinutes: true } }),
  ]);
  return {
    days: Object.fromEntries(statuses.map((s) => [s.status, s._count])) as Partial<Record<string, number>>,
    workedMinutes: sums._sum.workedMinutes ?? 0,
    lateMinutes: sums._sum.lateMinutes ?? 0,
    earlyLeaveMinutes: sums._sum.earlyLeaveMinutes ?? 0,
    overtimeMinutes: sums._sum.overtimeMinutes ?? 0,
  };
};
