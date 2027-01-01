import type { AttendanceDay, PenaltyMethod, Prisma, RequestStatus, ViolationTrigger } from '@prisma/client';
import { isoDate } from '../../lib/dates.js';
import { prisma } from '../../lib/prisma.js';
import { approversFor, notify, userOfEmployee } from '../notifications/service.js';
import { isLocked, lockedMonths } from '../payroll/lock.js';
import { getSettings } from '../settings/service.js';

export const ruleInclude = {
  steps: { include: { penaltyType: true }, orderBy: { order: 'asc' } },
  branch: { select: { id: true, name: true, nameEn: true } },
  department: { select: { id: true, name: true, nameEn: true } },
} satisfies Prisma.PenaltyRuleInclude;
export type Rule = Prisma.PenaltyRuleGetPayload<{ include: typeof ruleInclude }>;

type Day = Pick<AttendanceDay, 'date' | 'status' | 'lateMinutes' | 'earlyLeaveMinutes' | 'missingCheckOut' | 'scheduledEnd'>;
interface Person { branchId: string; departmentId: string | null }
interface Violation { date: Date; trigger: ViolationTrigger; minutes: number; endedAt: Date }

/** A penalty that a rule created earlier. */
export interface Existing {
  id: string; date: Date; trigger: ViolationTrigger | null; ruleId: string | null; minutes: number | null; occurrence: number | null;
  status: RequestStatus; decidedById: string | null; settledAt: Date | null;
}
export interface Step {
  date: Date; trigger: ViolationTrigger; minutes: number; occurrence: number;
  rule: Rule; penaltyTypeId: string; method: PenaltyMethod; value: number;
}
export type Action = { kind: 'withdraw'; row: Existing } | { kind: 'put'; row: Existing | null; step: Step };

const violationsOf = (d: Day): Violation[] => {
  const v = (trigger: ViolationTrigger, minutes: number): Violation => ({ date: d.date, trigger, minutes, endedAt: d.scheduledEnd! });
  // Without scheduled hours there is nothing to violate.
  if (!d.scheduledEnd) return [];
  if (d.status === 'ABSENT') return [v('ABSENCE', 0)];
  return [
    ...(d.lateMinutes > 0 ? [v('LATE', d.lateMinutes)] : []),
    ...(d.earlyLeaveMinutes > 0 ? [v('EARLY_LEAVE', d.earlyLeaveMinutes)] : []),
    ...(d.missingCheckOut ? [v('MISSING_CHECK_OUT', 0)] : []),
  ];
};

const timed = (t: ViolationTrigger) => t === 'LATE' || t === 'EARLY_LEAVE';
const closeness = (r: Rule) => (r.departmentId ? 2 : r.branchId ? 1 : 0);

const pickRule = (rules: Rule[], v: Violation, who: Person) =>
  rules
    .filter((r) => r.isActive && r.trigger === v.trigger && r.startDate <= v.date
      && (!timed(v.trigger) || v.minutes >= r.minMinutes)
      && (!r.branchId || r.branchId === who.branchId) && (!r.departmentId || r.departmentId === who.departmentId))
    .sort((a, b) => closeness(b) - closeness(a) || b.minMinutes - a.minMinutes || a.createdAt.getTime() - b.createdAt.getTime())[0];

const keyOf = (x: { date: Date; trigger: ViolationTrigger | null }) => `${isoDate(x.date)}/${x.trigger}`;

/**
 * Compares one person's violations with the penalties already made and says what to change.
 * People's decisions and settled penalties are never touched, except that a violation which
 * turns out not to have happened takes its unsettled penalty with it.
 */
export const planPenalties = (input: {
  who: Person; days: Day[]; existing: Existing[]; rules: Rule[];
  /** Whether this run may change penalties on this date. */
  open: (date: Date) => boolean;
  /** New penalties are made only for shifts that ended by then. */
  endedBy: Date;
}): Action[] => {
  const { who, rules, open, endedBy } = input;
  const violations = new Map(input.days.filter((d) => open(d.date)).flatMap(violationsOf).map((v) => [keyOf(v), v]));
  const rows = new Map(input.existing.map((p) => [keyOf(p), p]));
  const byId = new Map(rules.map((r) => [r.id, r]));
  const actions: Action[] = [];

  const seen = new Map<string, number>();
  const counter = (rule: Rule, date: Date) => `${rule.id}/${isoDate(date).slice(0, rule.period === 'MONTH' ? 7 : 4)}`;
  const tally = (rule: Rule | undefined, date: Date) => {
    if (rule) seen.set(counter(rule, date), (seen.get(counter(rule, date)) ?? 0) + 1);
  };

  for (const key of [...new Set([...rows.keys(), ...violations.keys()])].sort()) {
    const row = rows.get(key) ?? null;
    const v = violations.get(key);
    const active = row?.status === 'PENDING' || row?.status === 'APPROVED';
    const recorded = row?.ruleId ? byId.get(row.ruleId) : undefined;
    if (row && (row.settledAt || !open(row.date) || (!active && row.decidedById))) {
      // A penalty that someone rejected or cancelled does not count towards the next one.
      if (active) tally(recorded, row.date);
      continue;
    }
    if (!v) {
      if (row && active) actions.push({ kind: 'withdraw', row });
      continue;
    }
    if (row && active && row.decidedById) {
      tally(recorded, row.date);
      continue;
    }
    // While the facts stay the same, so does the rule: editing rules does not rewrite the past.
    const same = active && row?.minutes === v.minutes && recorded;
    const rule = same || pickRule(rules, v, who);
    if (!rule) {
      if (row && active) actions.push({ kind: 'withdraw', row });
      continue;
    }
    if (!active && v.endedAt > endedBy) continue;
    const occurrence = (seen.get(counter(rule, v.date)) ?? 0) + 1;
    tally(rule, v.date);
    if (same && row?.occurrence === occurrence) continue;
    const type = rule.steps[Math.min(occurrence, rule.steps.length) - 1]!.penaltyType;
    actions.push({ kind: 'put', row, step: { ...v, occurrence, rule, penaltyTypeId: type.id, method: type.method, value: Number(type.value) } });
  }
  return actions;
};

const violating: Prisma.AttendanceDayWhereInput = {
  OR: [{ status: 'ABSENT' }, { lateMinutes: { gt: 0 } }, { earlyLeaveMinutes: { gt: 0 } }, { missingCheckOut: true }],
};
const person = { id: true, branchId: true, departmentId: true } as const;
const group = <T extends { employeeId: string }>(list: T[]) => {
  const map = new Map<string, T[]>();
  for (const x of list) map.set(x.employeeId, [...(map.get(x.employeeId) ?? []), x]);
  return map;
};

/** Brings automatic penalties in line with attendance between two dates. Safe to repeat. */
export const applyRules = async (from: Date, to: Date, { skipDelay = false, now = new Date() } = {}) => {
  const delay = skipDelay ? 0 : (await getSettings()).penaltyRuleDelayHours * 3_600_000;
  const done = await prisma.$transaction(
    async (tx) => {
      // The payroll lock: a month must not be locked between reading it and adding a penalty to it.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(7203)`;
      const rules = await tx.penaltyRule.findMany({ include: ruleInclude });
      if (rules.length === 0) return [];
      const locked = await lockedMonths(tx);
      const open = (d: Date) => d >= from && d <= to && !isLocked(locked, d);
      const yearStart = new Date(Date.UTC(from.getUTCFullYear(), 0, 1));
      const [days, rows] = await Promise.all([
        tx.attendanceDay.findMany({ where: { AND: [violating, { date: { gte: from, lte: to } }] } }),
        // Earlier ones in the year decide which time this is.
        tx.penalty.findMany({ where: { ruleId: { not: null }, date: { gte: yearStart, lte: to } } }),
      ]);
      const daysOf = group(days), rowsOf = group(rows);
      const employees = await tx.employee.findMany({ where: { id: { in: [...new Set([...daysOf.keys(), ...rowsOf.keys()])] } }, select: person });

      const changes: { action: Action; employeeId: string; branchId: string; penaltyId: string; type: string; status: RequestStatus }[] = [];
      for (const e of employees) {
        const actions = planPenalties({ who: e, days: daysOf.get(e.id) ?? [], existing: rowsOf.get(e.id) ?? [], rules, open, endedBy: new Date(now.getTime() - delay) });
        for (const action of actions) {
          const { row } = action;
          let data: Prisma.PenaltyUncheckedUpdateManyInput;
          if (action.kind === 'withdraw') {
            data = { status: 'CANCELLED', decidedById: null, decidedAt: now, decisionNote: 'AUTO_WITHDRAWN' };
          } else {
            const { step: s } = action;
            const keep = row && row.status !== 'CANCELLED';
            const status = keep ? row.status : s.rule.autoApprove ? 'APPROVED' : 'PENDING';
            data = {
              ruleId: s.rule.id, minutes: s.minutes, occurrence: s.occurrence, replacesTime: s.rule.replacesTime, reason: s.rule.name,
              penaltyTypeId: s.penaltyTypeId, method: s.method, value: s.value, status, decidedById: null, decidedAt: status === 'APPROVED' ? now : null, decisionNote: null,
            };
          }
          let id = row?.id;
          if (row) {
            // Someone may have decided it in the meantime, and then their decision stands.
            const { count } = await tx.penalty.updateMany({ where: { id: row.id, status: row.status, decidedById: row.decidedById, settledAt: null }, data });
            if (count === 0) continue;
          } else if (action.kind === 'put') {
            const create = { ...data, employeeId: e.id, date: action.step.date, trigger: action.step.trigger } as Prisma.PenaltyUncheckedCreateInput;
            id = (await tx.penalty.create({ data: create })).id;
          }
          const after = await tx.penalty.findUniqueOrThrow({ where: { id }, include: { penaltyType: true } });
          await tx.auditLog.create({
            data: {
              userName: 'System', action: action.kind === 'withdraw' ? 'CANCELLED' : row ? 'UPDATE' : 'CREATE', entity: 'Penalty', entityId: after.id,
              before: row ? (JSON.parse(JSON.stringify(row)) as Prisma.InputJsonObject) : undefined, after: JSON.parse(JSON.stringify(after)) as Prisma.InputJsonObject,
            },
          });
          changes.push({ action, employeeId: e.id, branchId: e.branchId, penaltyId: after.id, type: after.penaltyType.name, status: after.status });
        }
      }
      return changes;
    },
    { timeout: 60_000, maxWait: 30_000 },
  );

  const waiting = new Map<string, number>();
  for (const c of done) {
    const was = c.action.row?.status;
    const data = { penaltyId: c.penaltyId, type: c.type, date: isoDate(c.action.kind === 'put' ? c.action.step.date : c.action.row.date) };
    if (c.status === 'APPROVED') await notify(await userOfEmployee(c.employeeId), 'PENALTY_APPROVED', data);
    else if (c.status === 'CANCELLED' && was === 'APPROVED') await notify(await userOfEmployee(c.employeeId), 'PENALTY_CANCELLED', data);
    else if (c.status === 'PENDING' && was !== 'PENDING') waiting.set(c.branchId, (waiting.get(c.branchId) ?? 0) + 1);
  }
  // One message per approver, however many penalties there are.
  const perUser = new Map<string, number>();
  for (const [branchId, count] of waiting) for (const id of await approversFor(branchId)) perUser.set(id, (perUser.get(id) ?? 0) + count);
  for (const [id, count] of perUser) await notify([id], 'PENALTY_RULES_PENDING', { count });

  const of = (test: (c: (typeof done)[number]) => boolean) => done.filter(test).length;
  return { created: of((c) => c.action.kind === 'put' && !c.action.row), updated: of((c) => c.action.kind === 'put' && Boolean(c.action.row)), withdrawn: of((c) => c.action.kind === 'withdraw') };
};

/** What a rule would do to a month by itself, without saving anything. Ignores its start date and whether it is active. */
export const previewRule = async (rule: Rule, from: Date, to: Date, now = new Date()) => {
  const days = group(await prisma.attendanceDay.findMany({ where: { AND: [violating, { date: { gte: from, lte: to } }] } }));
  const employees = await prisma.employee.findMany({ where: { id: { in: [...days.keys()] } }, select: { ...person, code: true, name: true, nameEn: true }, orderBy: { code: 'asc' } });
  const trial = { ...rule, isActive: true, startDate: from };
  return employees.flatMap(({ branchId, departmentId, ...employee }) =>
    planPenalties({ who: { branchId, departmentId }, days: days.get(employee.id)!, existing: [], rules: [trial], open: () => true, endedBy: now })
      .flatMap((a) => (a.kind === 'put' ? [{ employee, date: a.step.date, minutes: a.step.minutes, occurrence: a.step.occurrence, penaltyType: named(rule, a.step.penaltyTypeId), method: a.step.method, value: a.step.value }] : [])));
};
const named = (rule: Rule, typeId: string) => {
  const { id, name, nameEn } = rule.steps.find((s) => s.penaltyTypeId === typeId)!.penaltyType;
  return { id, name, nameEn };
};
