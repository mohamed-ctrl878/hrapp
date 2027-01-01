import type { Branch, Employee, User } from '@prisma/client';
import { beforeAll, describe, expect, it } from 'vitest';
import { eachDay, isoDate, weekday } from '../src/lib/dates.js';
import { prisma } from '../src/lib/prisma.js';
import { as, createBranch, createEmployee, createUser, unique } from './helpers.js';

let hr: User, branch: Branch, perfect: Employee, late: Employee, absent: Employee, joined: Employee, away: Employee;
const MONTH = '2026-02';
const workDays = eachDay(new Date('2026-02-01'), new Date('2026-02-28')).filter((d) => ![5, 6].includes(weekday(d))).map(isoDate);

const person = async (arrive: (i: number) => string | null, extra = {}) => {
  const e = await createEmployee({ branchId: branch.id, ...extra });
  await prisma.employeeSalary.create({ data: { employeeId: e.id, baseSalary: 9000, effectiveMonth: new Date('2026-01-01') } });
  await prisma.attendancePunch.createMany({
    data: workDays.flatMap((d, i) => { const t = arrive(i); return t && new Date(d) >= e.hireDate ? [t, '15:00'].map((x) => ({ employeeId: e.id, timestamp: new Date(`${d}T${x}:00Z`), source: 'MANUAL' as const })) : []; }),
  });
  return e;
};
beforeAll(async () => {
  hr = await createUser('HR_MANAGER');
  branch = await createBranch({ offDays: [5, 6] });
  perfect = await person(() => '07:00');
  late = await person((i) => (i < 2 ? '07:30' : '07:00'));
  absent = await person((i) => (i ? '07:00' : null));
  joined = await person(() => '07:00', { hireDate: new Date('2026-02-10') });
  away = await person(() => null);
  const type = await prisma.leaveType.create({ data: { name: unique() } });
  await prisma.leaveRequest.create({ data: { employeeId: away.id, leaveTypeId: type.id, startDate: new Date('2026-02-01'), endDate: new Date('2026-02-28'), days: 20, status: 'APPROVED', requestedById: hr.id } });
});

const reward = (extra: object = {}) => ({ name: unique(), method: 'FIXED', value: 500, maxLateDays: 0, maxAbsentDays: 0, startMonth: MONTH, ...extra });
const paid = async () => {
  await prisma.payrollRun.deleteMany();
  const { id } = (await as(hr).post('/payroll/runs', { month: MONTH }).expect(201)).body.data;
  await as(hr).post(`/payroll/runs/${id}/process`).expect(200);
  const slips = await prisma.payslip.findMany({ where: { runId: id } });
  return [perfect, late, absent, joined, away].map((e) => (slips.find((s) => s.employeeId === e.id)!.lines as { kind: string; amount: number }[]).filter((l) => l.kind === 'INCENTIVE').reduce((n, l) => n + l.amount, 0));
};

describe('attendance rewards', () => {
  it('go to those who worked the whole month within the limits, and only the largest is paid', async () => {
    const top = (await as(hr).post('/attendance-rewards', reward()).expect(201)).body.data;
    await as(hr).post('/attendance-rewards', reward({ value: 200, maxLateDays: 2 })).expect(201);
    expect(await paid()).toEqual([500, 200, 0, 0, 0]);
    await as(hr).put(`/attendance-rewards/${top.id}`, { isActive: false }).expect(200);
    await as(hr).post('/attendance-rewards', reward({ method: 'DAYS', value: 2, maxAbsentDays: 1 })).expect(201);
    expect(await paid()).toEqual([600, 200, 600, 0, 0]);
  });

  it('follow the branch and the first month', async () => {
    await prisma.attendanceReward.deleteMany();
    await as(hr).post('/attendance-rewards', reward({ branchId: (await createBranch()).id })).expect(201);
    await as(hr).post('/attendance-rewards', reward({ startMonth: '2026-03' })).expect(201);
    expect(await paid()).toEqual([0, 0, 0, 0, 0]);
  });

  it('can stop at a number of leave days', async () => {
    await prisma.attendanceReward.deleteMany();
    const day = new Date(workDays[3]!);
    const type = await prisma.leaveType.create({ data: { name: unique() } });
    await prisma.leaveRequest.create({ data: { employeeId: perfect.id, leaveTypeId: type.id, startDate: day, endDate: day, days: 1, status: 'APPROVED', requestedById: hr.id } });
    const r = (await as(hr).post('/attendance-rewards', reward({ maxLeaveDays: 0 })).expect(201)).body.data;
    expect((await paid())[0]).toBe(0);
    await as(hr).put(`/attendance-rewards/${r.id}`, { maxLeaveDays: null }).expect(200);
    expect((await paid())[0]).toBe(500);
  });

  it('are HR’s to manage, with valid values', async () => {
    for (const role of ['SYSTEM_ADMIN', 'BRANCH_MANAGER', 'EMPLOYEE'] as const) await as(await createUser(role, { branchId: branch.id })).get('/attendance-rewards').expect(403);
    await as(hr).post('/attendance-rewards', reward({ value: 0 })).expect(400);
    await as(hr).post('/attendance-rewards', reward({ method: 'DAYS', value: 31 })).expect(400);
    await as(hr).post('/attendance-rewards', reward({ method: 'WARNING' })).expect(400);
  });
});
