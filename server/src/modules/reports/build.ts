import type { Prisma, RequestStatus } from '@prisma/client';
import { DateTime } from 'luxon';
import { addDays, isoDate } from '../../lib/dates.js';
import { badRequest } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { isEarning, type LineKind, type PayLine } from '../payroll/calculate.js';
import { labels, nameIn } from './labels.js';
import type { PayslipDocument } from './pdf.js';
import type { Cell, Lang, Report, ReportColumn } from './types.js';

export const MAX_ROWS = 50_000;
export interface Filters { from: Date; to: Date; employee: Prisma.EmployeeWhereInput; lang: Lang; subtitle: string }

const assertSize = (count: number) => {
  if (count > MAX_ROWS) throw badRequest('REPORT_TOO_LARGE', 'Too much data for one report. Choose a shorter period or one branch.');
};
const named = { select: { name: true, nameEn: true } } as const;
const person = { select: { id: true, code: true, name: true, nameEn: true, branch: { select: { id: true, name: true, nameEn: true, timezone: true } }, department: named } } as const;
type Person = Prisma.EmployeeGetPayload<typeof person>;

const ATTENDED = ['PRESENT', 'LATE', 'EARLY_LEAVE'];
const identity = (lang: Lang) => {
  const t = labels(lang);
  const n = nameIn(lang);
  const columns: ReportColumn[] = [
    { key: 'code', label: t.code, type: 'text', width: 9 }, { key: 'name', label: t.name, type: 'text', width: 18 }, { key: 'branch', label: t.branch, type: 'text', width: 12 }, { key: 'department', label: t.department, type: 'text', width: 12 },
  ];
  // The id has no column: the screen uses it to link to the employee.
  return { columns, cells: (e: Person): Record<string, Cell> => ({ employeeId: e.id, code: e.code, name: n(e), branch: n(e.branch), department: n(e.department) }) };
};

const attendanceWhere = (f: Filters): Prisma.AttendanceDayWhereInput => ({ date: { gte: f.from, lte: f.to }, employee: f.employee });

export const attendanceByDay = async (f: Filters): Promise<Report> => {
  const t = labels(f.lang), id = identity(f.lang), n = nameIn(f.lang);
  const where = attendanceWhere(f);
  assertSize(await prisma.attendanceDay.count({ where }));
  const days = await prisma.attendanceDay.findMany({ where, include: { employee: person, shift: named }, orderBy: [{ date: 'asc' }, { employee: { name: 'asc' } }] });
  const time = (d: Date | null, zone: string) => d && DateTime.fromJSDate(d, { zone }).toFormat('HH:mm');
  return {
    title: t.attendanceDay, subtitle: f.subtitle,
    columns: [
      { key: 'date', label: t.date, type: 'date', width: 9 }, ...id.columns.slice(0, 3), { key: 'shift', label: t.shift, type: 'text', width: 10 }, { key: 'checkIn', label: t.checkIn, type: 'text', width: 7 }, { key: 'checkOut', label: t.checkOut, type: 'text', width: 7 },
      { key: 'worked', label: t.worked, type: 'minutes', width: 8, total: true }, { key: 'late', label: t.late, type: 'minutes', width: 7, total: true }, { key: 'early', label: t.early, type: 'minutes', width: 7, total: true }, { key: 'overtime', label: t.overtime, type: 'minutes', width: 7, total: true },
      { key: 'status', label: t.status, type: 'text', width: 10 },
    ],
    rows: days.map((d) => ({
      ...id.cells(d.employee), date: isoDate(d.date), shift: n(d.shift), checkIn: time(d.checkIn, d.employee.branch.timezone), checkOut: time(d.checkOut, d.employee.branch.timezone),
      worked: d.workedMinutes, late: d.lateMinutes, early: d.earlyLeaveMinutes, overtime: d.overtimeMinutes, status: t.attendanceStatus[d.status],
    })),
  };
};

interface Sums { present: number; absent: number; leave: number; lateDays: number; worked: number; late: number; overtime: number; longest: number }
/** Adds attendance up per employee in the database, so long periods stay cheap. */
const sumByEmployee = async (f: Filters) => {
  const where = attendanceWhere(f);
  const [statuses, minutes, lateDays, people] = await Promise.all([
    prisma.attendanceDay.groupBy({ by: ['employeeId', 'status'], where, _count: true }),
    prisma.attendanceDay.groupBy({ by: ['employeeId'], where, _sum: { workedMinutes: true, lateMinutes: true, overtimeMinutes: true }, _max: { lateMinutes: true } }),
    prisma.attendanceDay.groupBy({ by: ['employeeId'], where: { ...where, lateMinutes: { gt: 0 } }, _count: true }),
    prisma.employee.findMany({ where: { AND: [f.employee, { days: { some: { date: { gte: f.from, lte: f.to } } } }] }, ...person, orderBy: { name: 'asc' } }),
  ]);
  const sums = new Map<string, Sums>(people.map((e) => [e.id, { present: 0, absent: 0, leave: 0, lateDays: 0, worked: 0, late: 0, overtime: 0, longest: 0 }]));
  for (const s of statuses) {
    const row = sums.get(s.employeeId)!;
    if (ATTENDED.includes(s.status)) row.present += s._count;
    if (s.status === 'ABSENT') row.absent += s._count;
    if (s.status === 'LEAVE') row.leave += s._count;
  }
  for (const m of minutes) Object.assign(sums.get(m.employeeId)!, { worked: m._sum.workedMinutes ?? 0, late: m._sum.lateMinutes ?? 0, overtime: m._sum.overtimeMinutes ?? 0, longest: m._max.lateMinutes ?? 0 });
  for (const l of lateDays) sums.get(l.employeeId)!.lateDays = l._count;
  return people.map((e) => ({ person: e, ...sums.get(e.id)! }));
};
const rate = (s: { present: number; absent: number }) => (s.present + s.absent ? Math.round((s.present / (s.present + s.absent)) * 1000) / 10 : null);

const summaryColumns = (lang: Lang): ReportColumn[] => {
  const t = labels(lang);
  return [
    { key: 'present', label: t.presentDays, type: 'number', width: 8, total: true }, { key: 'absent', label: t.absentDays, type: 'number', width: 8, total: true }, { key: 'leave', label: t.leaveDays, type: 'number', width: 8, total: true }, { key: 'lateDays', label: t.lateDays, type: 'number', width: 8, total: true },
    { key: 'worked', label: t.worked, type: 'minutes', width: 9, total: true }, { key: 'late', label: t.late, type: 'minutes', width: 8, total: true }, { key: 'overtime', label: t.overtime, type: 'minutes', width: 8, total: true }, { key: 'rate', label: t.rate, type: 'percent', width: 8 },
  ];
};

export const attendanceByEmployee = async (f: Filters): Promise<Report> => {
  const id = identity(f.lang);
  const rows = await sumByEmployee(f);
  return { title: labels(f.lang).attendanceEmployee, subtitle: f.subtitle, columns: [...id.columns, ...summaryColumns(f.lang)], rows: rows.map(({ person: e, ...s }) => ({ ...id.cells(e), ...s, rate: rate(s) })) };
};

export const attendanceByBranch = async (f: Filters): Promise<Report> => {
  const t = labels(f.lang), n = nameIn(f.lang);
  const branches = new Map<string, Sums & { branch: Cell; employees: number }>();
  for (const { person: e, ...s } of await sumByEmployee(f)) {
    const row = branches.get(e.branch.id);
    if (!row) branches.set(e.branch.id, { ...s, branch: n(e.branch), employees: 1 });
    else {
      row.employees += 1;
      for (const k of ['present', 'absent', 'leave', 'lateDays', 'worked', 'late', 'overtime'] as const) row[k] += s[k];
    }
  }
  return {
    title: t.attendanceBranch, subtitle: f.subtitle,
    columns: [{ key: 'branch', label: t.branch, type: 'text', width: 20 }, { key: 'employees', label: t.employees, type: 'number', width: 9, total: true }, ...summaryColumns(f.lang)],
    rows: [...branches.values()].map((b) => ({ ...b, rate: rate(b) })),
  };
};

export const lateness = async (f: Filters): Promise<Report> => {
  const t = labels(f.lang), id = identity(f.lang);
  const rows = (await sumByEmployee(f)).filter((r) => r.late > 0).sort((a, b) => b.late - a.late);
  return {
    title: t.lateness, subtitle: f.subtitle,
    columns: [...id.columns, { key: 'lateDays', label: t.lateDays, type: 'number', width: 10, total: true }, { key: 'late', label: t.late, type: 'minutes', width: 10, total: true }, { key: 'longest', label: t.longest, type: 'minutes', width: 10 }],
    rows: rows.map(({ person: e, ...s }) => ({ ...id.cells(e), ...s })),
  };
};

export const penalties = async (f: Filters & { status?: RequestStatus }): Promise<Report> => {
  const t = labels(f.lang), id = identity(f.lang), n = nameIn(f.lang);
  const where: Prisma.PenaltyWhereInput = { date: { gte: f.from, lte: f.to }, status: f.status, employee: f.employee };
  assertSize(await prisma.penalty.count({ where }));
  const rows = await prisma.penalty.findMany({ where, include: { employee: person, penaltyType: named }, orderBy: [{ date: 'asc' }, { id: 'asc' }] });
  return {
    title: t.penalties, subtitle: f.subtitle,
    columns: [
      { key: 'date', label: t.date, type: 'date', width: 9 }, ...id.columns.slice(0, 3), { key: 'type', label: t.type, type: 'text', width: 13 }, { key: 'effect', label: t.effect, type: 'text', width: 10 }, { key: 'reason', label: t.reason, type: 'text', width: 24 }, { key: 'status', label: t.status, type: 'text', width: 8 },
    ],
    rows: rows.map((p) => ({
      ...id.cells(p.employee), date: isoDate(p.date), type: n(p.penaltyType), reason: p.reason, status: t.requestStatus[p.status],
      effect: p.method === 'WARNING' ? t.noEffect : p.method === 'DAYS' ? `${p.value.toNumber()} ${t.day}` : p.value.toFixed(2),
    })),
  };
};

export const leaves = async (f: Filters & { status?: RequestStatus }): Promise<Report> => {
  const t = labels(f.lang), id = identity(f.lang), n = nameIn(f.lang);
  const where: Prisma.LeaveRequestWhereInput = { startDate: { lte: f.to }, endDate: { gte: f.from }, status: f.status, employee: f.employee };
  assertSize(await prisma.leaveRequest.count({ where }));
  const rows = await prisma.leaveRequest.findMany({ where, include: { employee: person, leaveType: named }, orderBy: [{ startDate: 'asc' }, { id: 'asc' }] });
  return {
    title: t.leaves, subtitle: f.subtitle,
    columns: [
      ...id.columns.slice(0, 3), { key: 'type', label: t.type, type: 'text', width: 12 }, { key: 'from', label: t.from, type: 'date', width: 10 }, { key: 'to', label: t.to, type: 'date', width: 10 }, { key: 'days', label: t.days, type: 'number', width: 7, total: true }, { key: 'reason', label: t.reason, type: 'text', width: 22 }, { key: 'status', label: t.status, type: 'text', width: 9 },
    ],
    rows: rows.map((l) => ({ ...id.cells(l.employee), type: n(l.leaveType), from: isoDate(l.startDate), to: isoDate(l.endDate), days: l.days, reason: l.reason, status: t.requestStatus[l.status] })),
  };
};

const linesOf = (json: Prisma.JsonValue) => json as unknown as PayLine[];
const PAY_COLUMNS: [string, LineKind[]][] = [
  ['base', ['BASE']], ['allowances', ['ALLOWANCE']], ['incentives', ['INCENTIVE']], ['overtime', ['OVERTIME']],
  ['absence', ['ABSENCE', 'UNPAID_LEAVE']], ['lateness_', ['LATENESS']], ['penalties_', ['PENALTY']], ['fixed', ['DEDUCTION']], ['advances', ['ADVANCE']],
];

export const payrollSheet = async (month: Date, branchId: string | undefined, lang: Lang, subtitle: string): Promise<Report> => {
  const t = labels(lang), id = identity(lang);
  const rows = await prisma.payslip.findMany({ where: { run: { month }, branchId }, include: { employee: person, branch: { select: { name: true, nameEn: true } }, run: true }, orderBy: { employee: { name: 'asc' } } });
  const draft = rows[0] && rows[0].run.status !== 'LOCKED';
  return {
    title: t.payroll, subtitle: draft ? `${subtitle} · ${t.draft}` : subtitle,
    columns: [
      ...id.columns.slice(0, 3).map((c) => ({ ...c, width: c.key === 'name' ? 16 : 8 })),
      ...PAY_COLUMNS.map(([key]) => ({ key, label: t[key as 'base'], type: 'money' as const, width: 9, total: true })),
      { key: 'net', label: t.net, type: 'money', width: 10, total: true },
    ],
    rows: rows.map((p) => ({
      ...id.cells(p.employee), branch: nameIn(lang)(p.branch),
      ...Object.fromEntries(PAY_COLUMNS.map(([key, kinds]) => [key, linesOf(p.lines).filter((l) => kinds.includes(l.kind)).reduce((n, l) => n + Math.round(l.amount * 100), 0) / 100])),
      net: p.net.toNumber(),
    })),
  };
};

export const payslipInclude = { employee: { include: { position: named, department: named } }, branch: named, run: true } satisfies Prisma.PayslipInclude;
export const payslipDocument = (p: Prisma.PayslipGetPayload<{ include: typeof payslipInclude }>, lang: Lang): PayslipDocument => {
  const t = labels(lang), n = nameIn(lang);
  const label = (l: PayLine) => {
    const name = l.label ? n({ name: l.label, nameEn: l.labelEn ?? null })! : t.payLine[l.kind];
    const unit = l.kind === 'OVERTIME' || l.kind === 'LATENESS' ? t.minutesUnit : t.daysUnit;
    return `${l.kind === 'PENALTY' ? `${t.payLine.PENALTY}: ` : ''}${name}${l.quantity ? ` (${unit}: ${l.quantity})` : ''}`;
  };
  const pick = (earning: boolean) => linesOf(p.lines).filter((l) => isEarning(l.kind) === earning).map((l): [string, number] => [label(l), l.amount]);
  return {
    title: `${t.payslip} ${isoDate(p.run.month).slice(0, 7)}`, draft: p.run.status !== 'LOCKED',
    facts: [[t.name, n(p.employee)!], [t.code, p.employee.code], [t.branch, n(p.branch)!], [t.department, n(p.employee.department) ?? '—'], [t.position, n(p.employee.position) ?? '—'], [t.month, `${isoDate(p.run.month)} / ${isoDate(addDays(new Date(Date.UTC(p.run.month.getUTCFullYear(), p.run.month.getUTCMonth() + 1, 1)), -1))}`]],
    earnings: pick(true), deductions: pick(false),
    totals: { earnings: p.earnings.toNumber(), deductions: p.deductions.toNumber(), net: p.net.toNumber(), shortfall: p.shortfall.toNumber() },
  };
};
