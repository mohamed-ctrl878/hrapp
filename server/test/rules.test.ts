import type { Branch, Employee, PenaltyType, User } from '@prisma/client';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { recomputeWhere } from '../src/modules/attendance/service.js';
import { applyRules } from '../src/modules/penalties/rules.js';
import { as, createBranch, createEmployee, createUser, unique } from './helpers.js';

// March 2026: Sunday the 1st to Thursday the 5th are work days. Cairo is at UTC+2, hours 09:00–17:00.
const FROM = new Date('2026-03-01'), TO = new Date('2026-03-31');
let hr: User, admin: User, manager: User, self: User, branch: Branch, employee: Employee;
let warning: PenaltyType, half: PenaltyType, day: PenaltyType, fine: PenaltyType;

beforeAll(async () => {
  hr = await createUser('HR_MANAGER');
  admin = await createUser('SYSTEM_ADMIN');
  const type = (method: 'WARNING' | 'DAYS' | 'FIXED', value: number) => prisma.penaltyType.create({ data: { name: unique(), method, value } });
  [warning, half, day, fine] = await Promise.all([type('WARNING', 0), type('DAYS', 0.5), type('DAYS', 1), type('FIXED', 100)]);
});
beforeEach(async () => {
  await prisma.penalty.deleteMany();
  await prisma.penaltyRule.deleteMany();
  await prisma.payrollRun.deleteMany();
  branch = await createBranch({ offDays: [5, 6] });
  // Employed for these five work days, so that nothing else in the month counts.
  employee = await createEmployee({ branchId: branch.id, hireDate: FROM, terminationDate: new Date('2026-03-05') });
  manager = await createUser('BRANCH_MANAGER', { branchId: branch.id });
  self = await createUser('EMPLOYEE', { employeeId: employee.id });
});

const rule = (extra: object = {}) => ({
  name: unique(), trigger: 'LATE', minMinutes: 15, period: 'MONTH', autoApprove: true, replacesTime: true, startDate: '2026-03-01', branchId: branch.id, steps: [warning.id, half.id, day.id], ...extra,
});
const addRule = async (extra: object = {}) => (await as(hr).post('/penalty-rules', rule(extra)).expect(201)).body.data;
const at = (d: number, minutes: number) => new Date(Date.UTC(2026, 2, d, 7, minutes));
/** One number per work day: minutes late, or null for absent. */
const attend = async (late: (number | null)[], who = employee) => {
  await prisma.attendancePunch.deleteMany({ where: { employeeId: who.id } });
  await prisma.attendancePunch.createMany({
    data: late.flatMap((m, i) => (m === null ? [] : [at(i + 1, m), at(i + 1, 480)].map((timestamp) => ({ employeeId: who.id, timestamp, source: 'MANUAL' as const })))),
  });
  await recomputeWhere({ id: who.id }, FROM, TO);
};
const run = (options = {}) => applyRules(FROM, TO, options);
const penalties = async (who = employee) =>
  (await prisma.penalty.findMany({ where: { employeeId: who.id }, orderBy: [{ date: 'asc' }, { trigger: 'asc' }] })).map((p) => ({ id: p.id, day: p.date.getUTCDate(), trigger: p.trigger, status: p.status, type: p.penaltyTypeId, n: p.occurrence, value: p.value.toNumber() }));
const summary = async () => (await penalties()).map((p) => [p.day, p.status, p.n, p.value]);

describe('the rules', () => {
  it('escalate with each repeat, and the last step repeats', async () => {
    await addRule();
    await attend([20, 10, 30, 40, 50]);
    expect(await run()).toEqual({ created: 4, updated: 0, withdrawn: 0 });
    expect(await summary()).toEqual([[1, 'APPROVED', 1, 0], [3, 'APPROVED', 2, 0.5], [4, 'APPROVED', 3, 1], [5, 'APPROVED', 4, 1]]);
  });

  it('change nothing when they run again, even at the same moment', async () => {
    await addRule();
    await attend([20, 0, 30, 0, 0]);
    await Promise.all([run(), run(), run()]);
    expect(await penalties()).toHaveLength(2);
    expect(await run()).toEqual({ created: 0, updated: 0, withdrawn: 0 });
    expect(await prisma.notification.count({ where: { userId: self.id } })).toBe(2);
  });

  it('give a violation one penalty: the nearest rule, then the highest threshold', async () => {
    await addRule({ branchId: null, minMinutes: 1, steps: [fine.id] });
    await addRule({ minMinutes: 15, steps: [half.id] });
    await addRule({ minMinutes: 60, steps: [day.id] });
    await attend([5, 20, 90, 0, 0]);
    await run();
    expect((await penalties()).map((p) => p.type)).toEqual([fine.id, half.id, day.id]);
  });

  it('cover absence, early departure, and a missing check-out', async () => {
    for (const trigger of ['ABSENCE', 'EARLY_LEAVE', 'MISSING_CHECK_OUT']) await addRule({ trigger, steps: [fine.id] });
    await attend([null, 0, 0, 0, 0]);
    await prisma.attendancePunch.deleteMany({ where: { employeeId: employee.id, timestamp: { in: [at(2, 480), at(3, 480)] } } });
    await prisma.attendancePunch.create({ data: { employeeId: employee.id, timestamp: at(3, 400), source: 'MANUAL' } });
    await recomputeWhere({ id: employee.id }, FROM, TO);
    await run();
    expect((await penalties()).map((p) => [p.day, p.trigger])).toEqual([[1, 'ABSENCE'], [2, 'MISSING_CHECK_OUT'], [3, 'EARLY_LEAVE']]);
  });

  it('leave alone what came before the start date, and do nothing while switched off', async () => {
    const r = await addRule({ startDate: '2026-03-03', isActive: false });
    await attend([20, 20, 20, 0, 0]);
    await run();
    expect(await penalties()).toEqual([]);
    await as(hr).put(`/penalty-rules/${r.id}`, { isActive: true }).expect(200);
    await run();
    expect((await penalties()).map((p) => p.day)).toEqual([3]);
  });

  it('wait for the delay after the shift', async () => {
    await addRule();
    await attend([20, 0, 0, 0, 0]);
    const ended = at(1, 480).getTime();
    await run({ now: new Date(ended + 23 * 3_600_000) });
    expect(await penalties()).toEqual([]);
    await run({ now: new Date(ended + 24 * 3_600_000) });
    expect(await penalties()).toHaveLength(1);
  });

  it('keep separate counts per month, or one per year', async () => {
    const person = await createEmployee({ branchId: branch.id, hireDate: new Date('2026-03-31'), terminationDate: new Date('2026-04-01') });
    await prisma.attendancePunch.createMany({ data: [new Date('2026-03-31T07:30Z'), new Date('2026-03-31T15:00Z'), new Date('2026-04-01T07:30Z'), new Date('2026-04-01T15:00Z')].map((timestamp) => ({ employeeId: person.id, timestamp, source: 'MANUAL' as const })) });
    await recomputeWhere({ id: person.id }, FROM, new Date('2026-04-30'));
    const r = await addRule();
    const both = () => applyRules(FROM, new Date('2026-04-30'));
    await both();
    expect((await penalties(person)).map((p) => p.n)).toEqual([1, 1]);
    await as(hr).put(`/penalty-rules/${r.id}`, { period: 'YEAR' }).expect(200);
    await prisma.penalty.deleteMany({ where: { employeeId: person.id, date: { gte: new Date('2026-04-01') } } });
    // March lies outside this run but still counts.
    await applyRules(new Date('2026-04-01'), new Date('2026-04-30'));
    expect((await penalties(person)).map((p) => p.n)).toEqual([1, 2]);
  });
});

describe('when things change', () => {
  it('a corrected day takes its penalty back, and later ones step down', async () => {
    await addRule();
    await attend([20, 20, 20, 0, 0]);
    await run();
    await attend([0, 20, 20, 0, 0]);
    expect(await run()).toEqual({ created: 0, updated: 2, withdrawn: 1 });
    expect(await summary()).toEqual([[1, 'CANCELLED', 1, 0], [2, 'APPROVED', 1, 0], [3, 'APPROVED', 2, 0.5]]);
    await attend([20, 20, 20, 0, 0]);
    await run();
    expect((await summary()).map((s) => s[2])).toEqual([1, 2, 3]);
  });

  it('an approved permission excuses the lateness', async () => {
    await addRule();
    await attend([20, 0, 0, 0, 0]);
    await run();
    const p = (await as(self).post('/permissions', { date: '2026-03-01', fromTime: '09:00', toTime: '10:00', reason: 'Doctor' }).expect(201)).body.data;
    await as(hr).post(`/permissions/${p.id}/approve`).expect(200);
    await run();
    expect((await penalties())[0]!.status).toBe('CANCELLED');
  });

  it('a person’s decision stands, and a forgiven violation does not count as a repeat', async () => {
    await addRule({ autoApprove: false });
    await attend([20, 20, 20, 0, 0]);
    await run();
    const [first, second] = await penalties();
    expect(first!.status).toBe('PENDING');
    await as(hr).post(`/penalties/${first!.id}/reject`).expect(200);
    await as(hr).post(`/penalties/${second!.id}/approve`).expect(200);
    await run();
    expect(await summary()).toEqual([[1, 'REJECTED', 1, 0], [2, 'APPROVED', 2, 0.5], [3, 'PENDING', 2, 0.5]]);
  });

  it('editing a rule does not rewrite penalties already made', async () => {
    const r = await addRule({ steps: [half.id] });
    await attend([20, 0, 0, 0, 0]);
    await run();
    await as(hr).put(`/penalty-rules/${r.id}`, { minMinutes: 60, steps: [day.id] }).expect(200);
    expect(await run()).toEqual({ created: 0, updated: 0, withdrawn: 0 });
    expect(await summary()).toEqual([[1, 'APPROVED', 1, 0.5]]);
  });

  it('a locked month is left alone', async () => {
    await addRule();
    await attend([20, 0, 0, 0, 0]);
    await prisma.payrollRun.create({ data: { month: FROM, status: 'LOCKED' } });
    await run({ skipDelay: true });
    expect(await penalties()).toEqual([]);
  });
});

describe('pay', () => {
  // 30 working days of 8 hours: a day is 300 and a minute 0.625.
  const payslip = async () => {
    await prisma.employeeSalary.upsert({ where: { employeeId_effectiveMonth: { employeeId: employee.id, effectiveMonth: FROM } }, create: { employeeId: employee.id, baseSalary: 9000, effectiveMonth: FROM }, update: {} });
    await prisma.payrollRun.deleteMany();
    const { id } = (await as(hr).post('/payroll/runs', { month: '2026-03' }).expect(201)).body.data;
    await as(hr).post(`/payroll/runs/${id}/process`).expect(200);
    const slip = await prisma.payslip.findUniqueOrThrow({ where: { runId_employeeId: { runId: id, employeeId: employee.id } } });
    return Object.fromEntries((slip.lines as { kind: string; amount: number }[]).filter((l) => l.kind !== 'BASE').map((l) => [l.kind, l.amount]));
  };

  it('loses the penalty alone, or the lost time as well', async () => {
    const r = await addRule({ steps: [half.id] });
    await attend([40, 8, 0, 0, 0]);
    expect(await payslip()).toEqual({ PENALTY: 150, LATENESS: 5 }); // the 8 minutes have no penalty
    await prisma.penalty.deleteMany();
    await as(hr).put(`/penalty-rules/${r.id}`, { replacesTime: false }).expect(200);
    expect(await payslip()).toEqual({ PENALTY: 150, LATENESS: 30 });
  });

  it('can lose a fixed amount in place of the absent day', async () => {
    await addRule({ trigger: 'ABSENCE', steps: [fine.id] });
    await attend([null, 0, 0, 0, 0]);
    expect(await payslip()).toEqual({ PENALTY: 100 });
  });

  it('goes back to the usual deduction when the penalty is rejected', async () => {
    await addRule({ autoApprove: false, steps: [day.id] });
    await attend([40, 0, 0, 0, 0]);
    expect(await payslip()).toEqual({}); // still undecided, so neither is taken yet
    await as(hr).post(`/penalties/${(await penalties())[0]!.id}/reject`).expect(200);
    expect(await payslip()).toEqual({ LATENESS: 25 });
  });

  it('follows the multiplier for lost minutes', async () => {
    await attend([40, 0, 0, 0, 0]);
    await as(admin).put('/settings', { latenessDeductionRate: 2 }).expect(200);
    expect(await payslip()).toEqual({ LATENESS: 50 });
    await as(admin).put('/settings', { latenessDeductionRate: 0 }).expect(200);
    expect(await payslip()).toEqual({});
    await as(admin).put('/settings', { latenessDeductionRate: 1 }).expect(200);
  });
});

describe('the API', () => {
  it('is for HR only', async () => {
    for (const u of [manager, self, admin]) {
      await as(u).get('/penalty-rules').expect(403);
      await as(u).post('/penalty-rules', rule()).expect(403);
      await as(u).post('/penalty-rules/apply').expect(403);
    }
  });

  it('checks the steps and the department', async () => {
    await as(hr).post('/penalty-rules', rule({ steps: [] })).expect(400);
    await as(hr).post('/penalty-rules', rule({ steps: [hr.id] })).expect(400);
    const other = await prisma.department.create({ data: { branchId: (await createBranch()).id, name: 'Other' } });
    expect((await as(hr).post('/penalty-rules', rule({ departmentId: other.id })).expect(400)).body.error.code).toBe('DEPARTMENT_MISMATCH');
  });

  it('replaces the steps in order, and keeps them when they are not sent', async () => {
    const r = await addRule();
    const put = async (body: object) => (await as(hr).put(`/penalty-rules/${r.id}`, body).expect(200)).body.data.steps.map((s: { penaltyTypeId: string }) => s.penaltyTypeId);
    expect(await put({ steps: [day.id, half.id] })).toEqual([day.id, half.id]);
    expect(await put({ name: unique() })).toEqual([day.id, half.id]);
  });

  it('previews a month without saving anything', async () => {
    const r = await addRule({ isActive: false, startDate: '2026-06-01' });
    await attend([20, 30, 0, 0, 0]);
    const { data } = (await as(hr).get(`/penalty-rules/${r.id}/preview?month=2026-03`).expect(200)).body;
    expect(data.map((h: { minutes: number; occurrence: number; value: number }) => [h.minutes, h.occurrence, h.value])).toEqual([[20, 1, 0], [30, 2, 0.5]]);
    expect(await penalties()).toEqual([]);
  });

  it('tells approvers once, with the count', async () => {
    await addRule({ autoApprove: false });
    await attend([20, 30, 0, 0, 0]);
    await run();
    const sent = await prisma.notification.findMany({ where: { userId: manager.id } });
    expect(sent.map((n) => [n.type, n.data])).toEqual([['PENALTY_RULES_PENDING', { count: 2 }]]);
    expect(await prisma.notification.count({ where: { userId: self.id } })).toBe(0);
  });

  it('keeps a rule that has penalties', async () => {
    const r = await addRule();
    await attend([20, 0, 0, 0, 0]);
    await run();
    expect((await as(hr).delete(`/penalty-rules/${r.id}`).expect(409)).body.error.code).toBe('REFERENCE_CONFLICT');
    await as(hr).post('/penalty-rules/apply').expect(200);
  });
});
