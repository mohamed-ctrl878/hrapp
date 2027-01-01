import type { Prisma } from '@prisma/client';
import { config } from '../../config.js';
import { addDays, eachDay, isoDate, todayIn } from '../../lib/dates.js';
import { prisma } from '../../lib/prisma.js';

export const TREND_DAYS = 14;

interface Counts { employees: number; present: number; late: number; absent: number; onLeave: number }
/** Attended out of those who were expected. Null when nobody was. */
const rate = (c: { present: number; absent: number }) => (c.present + c.absent ? Math.round((c.present / (c.present + c.absent)) * 1000) / 10 : null);
const ATTENDED = ['PRESENT', 'LATE', 'EARLY_LEAVE'];

/** Everything on the dashboard, for the company or one branch. */
export const dashboard = async (branchId: string | null, now = new Date()) => {
  const inBranch: Prisma.EmployeeWhereInput = branchId ? { branchId } : {};
  const branches = await prisma.branch.findMany({ where: branchId ? { id: branchId } : {}, select: { id: true, name: true, nameEn: true, timezone: true } });
  const today = todayIn((branchId && branches[0]?.timezone) || config.DEFAULT_TIMEZONE, now);
  const from = addDays(today, 1 - TREND_DAYS);

  const [employees, days, trendRows, offlineDevices, wrongClocks, pendingLeaves, pendingPermissions, pendingPenalties] = await Promise.all([
    prisma.employee.findMany({
      where: { ...inBranch, status: { not: 'TERMINATED' }, hireDate: { lte: today } },
      select: { id: true, branchId: true, department: { select: { id: true, name: true, nameEn: true } } },
    }),
    prisma.attendanceDay.findMany({ where: { date: today, employee: inBranch }, select: { employeeId: true, status: true, lateMinutes: true } }),
    prisma.attendanceDay.groupBy({ by: ['date', 'status'], where: { date: { gte: from, lte: today }, employee: inBranch }, _count: true }),
    prisma.device.findMany({ where: { ...(branchId && { branchId }), isActive: true, isOnline: false }, select: { id: true, name: true, lastSeenAt: true, branch: { select: { id: true, name: true, nameEn: true } } }, orderBy: { name: 'asc' } }),
    prisma.device.findMany({ where: { ...(branchId && { branchId }), isActive: true, clockOffsetMinutes: { not: null } }, select: { id: true, name: true, clockOffsetMinutes: true, branch: { select: { id: true, name: true, nameEn: true } } }, orderBy: { name: 'asc' } }),
    prisma.leaveRequest.count({ where: { status: 'PENDING', employee: inBranch } }),
    prisma.permissionRequest.count({ where: { status: 'PENDING', employee: inBranch } }),
    prisma.penalty.count({ where: { status: 'PENDING', employee: inBranch } }),
  ]);

  const dayOf = new Map(days.map((d) => [d.employeeId, d]));
  const empty = (): Counts => ({ employees: 0, present: 0, late: 0, absent: 0, onLeave: 0 });
  const total = empty();
  const byBranch = new Map(branches.map((b) => [b.id, { id: b.id, name: b.name, nameEn: b.nameEn, ...empty() }]));
  // Branches often have departments of the same name, so each one carries its branch.
  const byDepartment = new Map<string, Counts & { id: string | null; name: string | null; nameEn: string | null; branch: { name: string; nameEn: string | null } | null }>();
  for (const e of employees) {
    const d = e.department;
    const department = byDepartment.get(d?.id ?? '') ?? { id: d?.id ?? null, name: d?.name ?? null, nameEn: d?.nameEn ?? null, branch: d ? { name: byBranch.get(e.branchId)!.name, nameEn: byBranch.get(e.branchId)!.nameEn } : null, ...empty() };
    byDepartment.set(d?.id ?? '', department);
    const day = dayOf.get(e.id);
    for (const c of [total, byBranch.get(e.branchId)!, department]) {
      c.employees += 1;
      if (!day) continue;
      if (ATTENDED.includes(day.status)) c.present += 1;
      if (day.lateMinutes > 0) c.late += 1;
      if (day.status === 'ABSENT') c.absent += 1;
      if (day.status === 'LEAVE') c.onLeave += 1;
    }
  }
  const finish = <T extends Counts>(rows: Iterable<T>) => [...rows].filter((r) => r.employees > 0).map((r) => ({ ...r, attendanceRate: rate(r) })).sort((a, b) => b.employees - a.employees);

  return {
    date: isoDate(today),
    updatedAt: now.toISOString(),
    totals: { ...total, attendanceRate: rate(total) },
    branches: finish(byBranch.values()),
    departments: finish(byDepartment.values()),
    trend: eachDay(from, today).map((date) => {
      const rows = trendRows.filter((r) => r.date.getTime() === date.getTime());
      const count = (match: (s: string) => boolean) => rows.filter((r) => match(r.status)).reduce((n, r) => n + r._count, 0);
      const c = { present: count((s) => ATTENDED.includes(s)), absent: count((s) => s === 'ABSENT') };
      return { date: isoDate(date), ...c, attendanceRate: rate(c) };
    }),
    alerts: { offlineDevices, wrongClocks, pendingLeaves, pendingPermissions, pendingPenalties },
  };
};
