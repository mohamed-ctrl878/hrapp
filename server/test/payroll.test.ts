import type { Branch, Employee, User } from '@prisma/client';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { recomputeWhere } from '../src/modules/attendance/service.js';
import { as, createBranch, createEmployee, createUser } from './helpers.js';

let hr: User, self: User, manager: User, admin: User, branch: Branch, employee: Employee, unpaidless: Employee;
const MONTH = '2026-02'; // 28 days; 20 work days with Friday and Saturday off
const days = Array.from({ length: 28 }, (_, i) => `2026-02-${String(i + 1).padStart(2, '0')}`).filter((d) => ![5, 6].includes(new Date(d).getUTCDay()));

/** Full attendance straight into the table, which is much faster than through the API. */
const attend = async (e: Employee, except: string[] = []) => {
  await prisma.attendancePunch.createMany({
    data: days.filter((d) => !except.includes(d)).flatMap((d) => ['07:00', '15:00'].map((t) => ({ employeeId: e.id, timestamp: new Date(`${d}T${t}:00Z`), source: 'MANUAL' as const }))),
  });
};
const payslipOf = (runId: string, employeeId: string) => prisma.payslip.findUnique({ where: { runId_employeeId: { runId, employeeId } } });

beforeAll(async () => {
  branch = await createBranch({ offDays: [5, 6] });
  employee = await createEmployee({ branchId: branch.id });
  unpaidless = await createEmployee({ branchId: branch.id });
  [hr, admin, manager, self] = await Promise.all([
    createUser('HR_MANAGER'), createUser('SYSTEM_ADMIN'), createUser('BRANCH_MANAGER', { branchId: branch.id }), createUser('EMPLOYEE', { employeeId: employee.id }),
  ]);
  await attend(employee, ['2026-02-02']);
});

describe('salaries', () => {
  it('keep a history, and the right one applies to each month', async () => {
    const set = (baseSalary: number, effectiveMonth: string) => as(hr).post(`/payroll/salaries/${employee.id}`, { baseSalary, effectiveMonth }).expect(201);
    await set(6000, '2025-01');
    await set(9000, '2026-02');
    await set(12000, '2026-03');
    const { data } = (await as(hr).get(`/payroll/salaries/${employee.id}`).expect(200)).body;
    expect(data.history.map((h: { baseSalary: string }) => h.baseSalary)).toEqual(['12000', '9000', '6000']);
    await as(hr).post(`/payroll/salaries/${employee.id}`, { baseSalary: 0, effectiveMonth: '2026-04' }).expect(400);
  });

  it('warn when outside the grade’s band', async () => {
    const grade = await prisma.grade.create({ data: { name: 'G', level: 1, minSalary: 1000, maxSalary: 5000 } });
    await prisma.employee.update({ where: { id: employee.id }, data: { gradeId: grade.id } });
    expect((await as(hr).get(`/payroll/salaries/${employee.id}`)).body.data.outsideBand).toBe(true);
  });

  it('are hidden from everyone but HR', async () => {
    for (const u of [manager, admin, self]) {
      for (const path of [`/payroll/salaries/${employee.id}`, '/payroll/runs', '/payroll/components']) await as(u).get(path).expect(403);
    }
  });
});

describe('a payroll month', () => {
  let runId: string, penaltyId: string, advanceId: string;
  const process = () => as(hr).post(`/payroll/runs/${runId}/process`);
  const lock = () => as(hr).post(`/payroll/runs/${runId}/lock`);

  it('is calculated from attendance, components, penalties, and advances', async () => {
    await as(hr).post('/payroll/components', { employeeId: employee.id, type: 'ALLOWANCE', name: 'انتقالات', amount: 500, startMonth: '2026-01' }).expect(201);
    await as(hr).post('/payroll/components', { employeeId: employee.id, type: 'INCENTIVE', name: 'حافز يناير', amount: 999, startMonth: '2026-01', endMonth: '2026-01' }).expect(201);
    const type = await prisma.penaltyType.create({ data: { name: 'Day', method: 'DAYS', value: 1 } });
    const penalty = async () => (await as(hr).post('/penalties', { employeeId: employee.id, penaltyTypeId: type.id, date: '2026-02-10', reason: 'Reason' }).expect(201)).body.data.id;
    penaltyId = await penalty();
    await penalty(); // never approved, so never deducted
    await as(hr).post(`/penalties/${penaltyId}/approve`).expect(200);
    advanceId = (await as(hr).post('/advances', { employeeId: employee.id, amount: 1000, installments: 2, startMonth: MONTH })).body.data.id;
    await as(hr).post(`/advances/${advanceId}/approve`).expect(200);

    runId = (await as(hr).post('/payroll/runs', { month: MONTH }).expect(201)).body.data.id;
    await as(hr).post('/payroll/runs', { month: MONTH }).expect(409);
    await lock().expect(409); // not calculated yet
    const { data } = (await process().expect(200)).body;
    expect(data.status).toBe('PROCESSED');
    expect(data.withoutSalary.map((e: Employee) => e.id)).toContain(unpaidless.id);
    // 9000 + 500 − one absence (300) − one penalty day (300) − one installment (500)
    expect((await payslipOf(runId, employee.id))!.net.toNumber()).toBe(8400);
  });

  it('can be calculated again without doubling anything', async () => {
    await process().expect(200);
    expect(await prisma.payslip.count({ where: { runId } })).toBe(1);
    expect((await payslipOf(runId, employee.id))!.net.toNumber()).toBe(8400);
  });

  it('hides payslips from employees until it is locked', async () => {
    expect((await as(self).get(`/payroll/payslips/${employee.id}`).expect(200)).body.data).toEqual([]);
    expect((await as(hr).get(`/payroll/payslips/${employee.id}`)).body.data).toHaveLength(1);
  });

  it('refuses to lock figures that are out of date', async () => {
    await as(hr).post(`/penalties/${penaltyId}/cancel`).expect(200);
    expect((await lock().expect(409)).body.error.code).toBe('RUN_OUTDATED');
    await process().expect(200);
    expect((await payslipOf(runId, employee.id))!.net.toNumber()).toBe(8700);
  });

  it('locks once, settles what it deducted, and tells employees', async () => {
    const results = (await Promise.all([lock(), lock()])).map((r) => r.status).sort();
    expect(results).toEqual([200, 409]);
    const schedule = await prisma.advanceInstallment.findMany({ where: { advanceId }, orderBy: { month: 'asc' } });
    expect(schedule.map((i) => Boolean(i.paidAt))).toEqual([true, false]);
    expect((await as(self).get(`/payroll/payslips/${employee.id}`)).body.data[0].net).toBe('8700');
    expect(await prisma.notification.count({ where: { userId: self.id, type: 'PAYSLIP_READY' } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { entity: 'PayrollRun', entityId: runId, action: 'LOCK' } })).toBe(1);
  });

  it('cannot be changed afterwards by any route', async () => {
    await process().expect(409);
    await as(hr).delete(`/payroll/runs/${runId}`).expect(409);
    const manual = await as(hr).post('/attendance/manual', { employeeId: employee.id, date: '2026-02-02', checkIn: '09:00', reason: 'Too late' }).expect(409);
    expect(manual.body.error.code).toBe('MONTH_LOCKED');
    await as(hr).post('/attendance/recalculate', { from: '2026-01-20', to: '2026-03-02' }).expect(409);
    await as(hr).post(`/payroll/salaries/${employee.id}`, { baseSalary: 1, effectiveMonth: MONTH }).expect(409);
    const type = await prisma.leaveType.create({ data: { name: 'L' } });
    const leave = (await as(hr).post('/leaves', { employeeId: employee.id, leaveTypeId: type.id, startDate: '2026-02-02', endDate: '2026-02-02' })).body.data;
    await as(hr).post(`/leaves/${leave.id}/approve`).expect(409);
    // a holiday declared later must not rewrite paid attendance either
    await as(hr).post('/holidays', { name: 'Late', startDate: '2026-02-02', endDate: '2026-02-02' }).expect(201);
    await recomputeWhere({}, new Date('2026-02-01'), new Date('2026-02-28'));
    const day = await prisma.attendanceDay.findUnique({ where: { employeeId_date: { employeeId: employee.id, date: new Date('2026-02-02') } } });
    expect(day!.status).toBe('ABSENT');
  });

  it('passes a penalty approved after the lock to the next month, once', async () => {
    const pending = await prisma.penalty.findFirstOrThrow({ where: { employeeId: employee.id, status: 'PENDING' } });
    await as(hr).post(`/penalties/${pending.id}/approve`).expect(200);
    const march = (await as(hr).post('/payroll/runs', { month: '2026-03' })).body.data.id;
    await as(hr).post(`/payroll/runs/${march}/process`).expect(200);
    const lines = (await payslipOf(march, employee.id))!.lines as { kind: string; refId?: string }[];
    expect(lines.filter((l) => l.kind === 'PENALTY').map((l) => l.refId)).toEqual([pending.id]);
    await as(hr).post(`/payroll/runs/${march}/lock`).expect(200);
    expect((await as(hr).post(`/penalties/${pending.id}/cancel`).expect(409)).body.error.code).toBe('PENALTY_SETTLED');
  });
});

describe('limits', () => {
  it('refuses a month that has not started, and deletes an open run', async () => {
    const future = (await as(hr).post('/payroll/runs', { month: '2099-01' })).body.data.id;
    expect((await as(hr).post(`/payroll/runs/${future}/process`).expect(409)).body.error.code).toBe('MONTH_NOT_STARTED');
    await as(hr).delete(`/payroll/runs/${future}`).expect(204);
  });

  it('keeps employees to their own payslips', async () => {
    await as(self).get(`/payroll/payslips/${unpaidless.id}`).expect(404);
    await as(manager).get(`/payroll/payslips/${employee.id}`).expect(403);
  });

  it('prorates someone who joined mid-month', async () => {
    const e = await createEmployee({ branchId: branch.id, hireDate: new Date('2026-04-16') });
    await prisma.employeeSalary.create({ data: { employeeId: e.id, baseSalary: 3000, effectiveMonth: new Date('2026-04-01') } });
    const id = (await as(hr).post('/payroll/runs', { month: '2026-04' })).body.data.id;
    await as(hr).post(`/payroll/runs/${id}/process`).expect(200);
    const lines = (await payslipOf(id, e.id))!.lines as { kind: string; amount: number }[];
    expect(lines.find((l) => l.kind === 'BASE')!.amount).toBe(1500);
  });
});
