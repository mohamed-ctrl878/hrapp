import type { AttendanceStatus, Prisma } from '@prisma/client';
import { config } from '../../config.js';
import { daysBetween, todayIn } from '../../lib/dates.js';
import { conflict, notFound } from '../../lib/errors.js';
import { type Db, prisma } from '../../lib/prisma.js';
import { recomputeWhere } from '../attendance/service.js';
import { applyRules } from '../penalties/rules.js';
import { getSettings } from '../settings/service.js';
import { calculatePay, type PayLine, type PayResult } from './calculate.js';

export const monthEnd = (month: Date) => new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0));

/** One payroll operation at a time. */
const lockPayroll = (tx: Prisma.TransactionClient) => tx.$executeRaw`SELECT pg_advisory_xact_lock(7203)`;

interface Computed { employeeId: string; branchId: string; baseSalary: number; result: PayResult }

/** Calculates the whole month from current data, without saving anything. */
const computeMonth = async (db: Db, month: Date) => {
  const end = monthEnd(month);
  const inMonth = { gte: month, lte: end };
  const rules = await getSettings(db);
  const employees = await db.employee.findMany({
    where: { hireDate: { lte: end }, OR: [{ terminationDate: null }, { terminationDate: { gte: month } }] },
    include: {
      salaries: { where: { effectiveMonth: { lte: month } }, orderBy: { effectiveMonth: 'desc' }, take: 1 },
      components: { where: { startMonth: { lte: month }, OR: [{ endMonth: null }, { endMonth: { gte: month } }] }, orderBy: { createdAt: 'asc' } },
      // Older ones approved after their month was locked are collected here too.
      penalties: { where: { status: 'APPROVED', settledAt: null, date: { lte: end } }, include: { penaltyType: true }, orderBy: [{ date: 'asc' }, { id: 'asc' }] },
      advances: { where: { status: 'APPROVED' }, include: { schedule: { where: { paidAt: null, month: { lte: month } } } } },
    },
    orderBy: { id: 'asc' },
  });
  const days = await db.attendanceDay.groupBy({
    by: ['employeeId', 'status', 'unpaidLeave'], where: { date: inMonth }, _count: true, _sum: { lateMinutes: true, earlyLeaveMinutes: true, overtimeMinutes: true },
  });
  const byEmployee = new Map<string, typeof days>();
  for (const d of days) byEmployee.set(d.employeeId, [...(byEmployee.get(d.employeeId) ?? []), d]);

  // Where a penalty stands in for the time lost, that time is not deducted as well.
  // One still waiting for a decision counts too: if approved later, it is deducted in a later month.
  const replaced = await db.penalty.findMany({
    where: { replacesTime: true, date: inMonth, status: { in: ['PENDING', 'APPROVED'] } }, select: { employeeId: true, date: true, trigger: true },
  });
  const covered = new Map<string, { late: number; absent: number }>();
  if (replaced.length) {
    const key = (d: { employeeId: string; date: Date }) => `${d.employeeId}/${d.date.getTime()}`;
    const rows = await db.attendanceDay.findMany({ where: { date: inMonth, employeeId: { in: [...new Set(replaced.map((p) => p.employeeId))] } } });
    const dayOf = new Map(rows.map((d) => [key(d), d]));
    for (const p of replaced) {
      const day = dayOf.get(key(p));
      const sum = covered.get(p.employeeId) ?? { late: 0, absent: 0 };
      if (p.trigger === 'LATE') sum.late += day?.lateMinutes ?? 0;
      if (p.trigger === 'EARLY_LEAVE') sum.late += day?.earlyLeaveMinutes ?? 0;
      if (p.trigger === 'ABSENCE' && day?.status === 'ABSENT') sum.absent += 1;
      covered.set(p.employeeId, sum);
    }
  }

  // Nobody has earned a month's reward before the month is over.
  const rewards = todayIn(config.DEFAULT_TIMEZONE) > end ? await db.attendanceReward.findMany({ where: { isActive: true, startMonth: { lte: month } }, orderBy: { createdAt: 'asc' } }) : [];

  const payslips: Computed[] = [];
  const withoutSalary: { id: string; code: string; name: string; nameEn: string | null }[] = [];
  for (const e of employees) {
    const salary = e.salaries[0];
    if (!salary) {
      withoutSalary.push({ id: e.id, code: e.code, name: e.name, nameEn: e.nameEn });
      continue;
    }
    const mine = byEmployee.get(e.id) ?? [];
    const count = (match: (d: (typeof days)[number]) => boolean) => mine.filter(match).reduce((n, d) => n + d._count, 0);
    const first = e.hireDate > month ? e.hireDate : month;
    const last = e.terminationDate && e.terminationDate < end ? e.terminationDate : end;
    const baseSalary = salary.baseSalary.toNumber();
    const employedDays = daysBetween(first, last) + 1;
    const daysWith = (...statuses: AttendanceStatus[]) => count((d) => statuses.includes(d.status));
    const earned = rewards.filter((r) =>
      employedDays === end.getUTCDate() && daysWith('PRESENT', 'LATE', 'EARLY_LEAVE') > 0
      && (!r.branchId || r.branchId === e.branchId) && (!r.departmentId || r.departmentId === e.departmentId)
      && daysWith('LATE', 'EARLY_LEAVE') <= r.maxLateDays && daysWith('ABSENT') <= r.maxAbsentDays
      && (r.maxLeaveDays === null || daysWith('LEAVE') <= r.maxLeaveDays));
    const result = calculatePay(
      {
        baseSalary,
        daysInMonth: end.getUTCDate(),
        employedDays,
        components: e.components.map((c) => ({ ...c, amount: c.amount.toNumber() })),
        attendance: {
          absentDays: count((d) => d.status === 'ABSENT') - (covered.get(e.id)?.absent ?? 0),
          unpaidLeaveDays: count((d) => d.status === 'LEAVE' && d.unpaidLeave),
          lateMinutes: mine.reduce((n, d) => n + (d._sum.lateMinutes ?? 0) + (d._sum.earlyLeaveMinutes ?? 0), 0) - (covered.get(e.id)?.late ?? 0),
          overtimeMinutes: mine.reduce((n, d) => n + (d._sum.overtimeMinutes ?? 0), 0),
        },
        penalties: e.penalties.map((p) => ({ id: p.id, name: p.penaltyType.name, nameEn: p.penaltyType.nameEn, method: p.method, value: p.value.toNumber() })),
        rewards: earned.map((r) => ({ ...r, value: r.value.toNumber() })),
        installments: e.advances
          .flatMap((a) => a.schedule)
          .sort((a, b) => a.month.getTime() - b.month.getTime() || a.id.localeCompare(b.id))
          .map((i) => ({ id: i.id, amount: i.amount.toNumber() })),
      },
      rules,
    );
    payslips.push({ employeeId: e.id, branchId: e.branchId, baseSalary, result });
  }
  return { payslips, withoutSalary };
};

const openRun = async (tx: Prisma.TransactionClient, id: string) => {
  await lockPayroll(tx);
  const run = await tx.payrollRun.findUnique({ where: { id } });
  if (!run) throw notFound('Payroll run');
  if (run.status === 'LOCKED') throw conflict('RUN_LOCKED', 'This payroll is locked');
  return run;
};

export const processRun = async (id: string) => {
  const run = await prisma.payrollRun.findUnique({ where: { id } });
  if (!run) throw notFound('Payroll run');
  if (run.status === 'LOCKED') throw conflict('RUN_LOCKED', 'This payroll is locked');
  if (run.month > todayIn(config.DEFAULT_TIMEZONE)) throw conflict('MONTH_NOT_STARTED', 'This month has not started yet');
  await recomputeWhere({}, run.month, monthEnd(run.month));
  // Once the month is over there is no later chance to penalise it, so the usual delay does not apply.
  const over = todayIn(config.DEFAULT_TIMEZONE) > monthEnd(run.month);
  await applyRules(run.month, monthEnd(run.month), { skipDelay: over });
  return prisma.$transaction(
    async (tx) => {
      await openRun(tx, id);
      const { payslips, withoutSalary } = await computeMonth(tx, run.month);
      await tx.payslip.deleteMany({ where: { runId: id } });
      await tx.payslip.createMany({
        data: payslips.map(({ result, ...p }) => ({ ...p, runId: id, ...result, lines: result.lines as unknown as Prisma.InputJsonValue })),
      });
      const updated = await tx.payrollRun.update({ where: { id }, data: { status: 'PROCESSED', processedAt: new Date() } });
      return { run: updated, employees: payslips.length, withoutSalary };
    },
    { timeout: 60_000, maxWait: 30_000 },
  );
};

/** Freezes the month. Refuses if anything changed since the figures were reviewed. */
export const lockRun = async (id: string, userId: string) =>
  prisma.$transaction(
    async (tx) => {
      const run = await openRun(tx, id);
      if (run.status !== 'PROCESSED') throw conflict('RUN_NOT_PROCESSED', 'Calculate this payroll before locking it');
      if (todayIn(config.DEFAULT_TIMEZONE) <= monthEnd(run.month)) throw conflict('MONTH_NOT_OVER', 'This month is not over yet');

      const stored = await tx.payslip.findMany({ where: { runId: id } });
      const { payslips } = await computeMonth(tx, run.month);
      // Key order differs once PostgreSQL has stored the JSON, so only the values are compared.
      const print = (employeeId: string, lines: PayLine[]) => `${employeeId}:${lines.map((l) => `${l.kind}/${l.amount}/${l.refId ?? ''}`).join()}`;
      const before = stored.map((p) => print(p.employeeId, p.lines as unknown as PayLine[])).sort();
      const now = payslips.map((p) => print(p.employeeId, p.result.lines)).sort();
      if (before.join('|') !== now.join('|')) throw conflict('RUN_OUTDATED', 'Data changed since the last calculation. Calculate again and review.');

      const refs = (kind: string) => payslips.flatMap((p) => p.result.lines.filter((l) => l.kind === kind).map((l) => l.refId!));
      const lockedAt = new Date();
      await tx.penalty.updateMany({ where: { id: { in: refs('PENALTY') } }, data: { settledAt: lockedAt } });
      await tx.advanceInstallment.updateMany({ where: { id: { in: refs('ADVANCE') } }, data: { paidAt: lockedAt } });
      return tx.payrollRun.update({ where: { id }, data: { status: 'LOCKED', lockedAt, lockedById: userId } });
    },
    { timeout: 60_000, maxWait: 30_000 },
  );

export const runTotals = async (runId: string) => {
  const { _sum, _count } = await prisma.payslip.aggregate({ where: { runId }, _sum: { earnings: true, deductions: true, net: true }, _count: true });
  return { employees: _count, earnings: _sum.earnings ?? 0, deductions: _sum.deductions ?? 0, net: _sum.net ?? 0 };
};

