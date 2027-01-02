import type { Branch, Employee, User } from '@prisma/client';
import { readSheet } from 'read-excel-file/node';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { as, createBranch, createEmployee, createUser } from './helpers.js';

let hr: User, manager: User, self: User, a: Branch, b: Branch, ali: Employee, mona: Employee, slipId: string;
const RANGE = 'from=2026-01-01&to=2026-01-31';
type Row = Record<string, string | number | null>;
const rows = async (user: User, path: string) => (await as(user).get(path).expect(200)).body.data as { rows: Row[]; totals: Row | null; total: number; title: string; subtitle: string };
const binary = (user: User, path: string) =>
  as(user).get(path).buffer(true).parse((res, done) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)).on('end', () => done(null, Buffer.concat(c))); });

beforeAll(async () => {
  a = await createBranch({ name: 'القاهرة', nameEn: 'Cairo' });
  b = await createBranch({ name: 'الإسكندرية', nameEn: 'Alexandria' });
  ali = await createEmployee({ branchId: a.id, name: 'علي حسن', nameEn: 'Ali Hassan' });
  mona = await createEmployee({ branchId: b.id, name: '=1+1' });
  [hr, manager, self] = await Promise.all([createUser('HR_MANAGER'), createUser('BRANCH_MANAGER', { branchId: a.id }), createUser('EMPLOYEE', { employeeId: ali.id })]);
  const day = (employeeId: string, d: string, data: object) => ({ employeeId, date: new Date(d), status: 'PRESENT' as const, ...data });
  await prisma.attendanceDay.createMany({ data: [
    day(ali.id, '2026-01-04', { workedMinutes: 480, checkIn: new Date('2026-01-04T07:00:00Z'), checkOut: new Date('2026-01-04T15:00:00Z') }),
    day(ali.id, '2026-01-05', { status: 'LATE', workedMinutes: 450, lateMinutes: 30 }),
    day(ali.id, '2026-01-06', { status: 'ABSENT' }),
    day(ali.id, '2026-02-01', { status: 'ABSENT' }),
    day(mona.id, '2026-01-04', { workedMinutes: 500, overtimeMinutes: 20 }),
  ] });
  const type = await prisma.penaltyType.create({ data: { name: 'خصم', method: 'DAYS', value: 1 } });
  const penalty = { penaltyTypeId: type.id, date: new Date('2026-01-10'), method: 'DAYS' as const, value: 1, requestedById: hr.id };
  await prisma.penalty.createMany({ data: [{ ...penalty, employeeId: ali.id, reason: 'approved one', status: 'APPROVED' }, { ...penalty, employeeId: ali.id, reason: 'pending one' }, { ...penalty, employeeId: mona.id, reason: 'other branch', status: 'APPROVED' }] });
  const leaveType = await prisma.leaveType.create({ data: { name: 'سنوية' } });
  await prisma.leaveRequest.create({ data: { employeeId: ali.id, leaveTypeId: leaveType.id, startDate: new Date('2025-12-30'), endDate: new Date('2026-01-02'), days: 3, requestedById: hr.id } });
  const run = await prisma.payrollRun.create({ data: { month: new Date('2026-01-01'), status: 'PROCESSED' } });
  const slip = { runId: run.id, baseSalary: 9000, earnings: 9500, deductions: 300.5, net: 9199.5, lines: [{ kind: 'BASE', amount: 9000 }, { kind: 'ALLOWANCE', amount: 500, label: 'سكن', labelEn: 'Housing' }, { kind: 'ABSENCE', amount: 300.5, quantity: 1 }] };
  slipId = (await prisma.payslip.create({ data: { ...slip, employeeId: ali.id, branchId: a.id } })).id;
  await prisma.payslip.create({ data: { ...slip, employeeId: mona.id, branchId: b.id } });
});

describe('attendance reports', () => {
  it('list each day in branch time, inside the period', async () => {
    const r = await rows(hr, `/reports/attendance?${RANGE}&lang=en`);
    expect(r.total).toBe(4);
    expect(r.rows.find((x) => x.name === 'Ali Hassan')).toMatchObject({ date: '2026-01-04', branch: 'Cairo', checkIn: '09:00', checkOut: '17:00', status: 'Present' });
    expect(r.totals).toMatchObject({ worked: 1430, late: 30, overtime: 20 });
  });

  it('add up per employee and per branch', async () => {
    const people = await rows(hr, `/reports/attendance?${RANGE}&groupBy=employee&lang=en`);
    expect(people.rows.find((x) => x.name === 'Ali Hassan')).toMatchObject({ present: 2, absent: 1, lateDays: 1, worked: 930, rate: 66.7 });
    const branches = await rows(hr, `/reports/attendance?${RANGE}&groupBy=branch&lang=en`);
    expect(branches.rows).toContainEqual(expect.objectContaining({ branch: 'Alexandria', employees: 1, present: 1, rate: 100 }));
    expect(branches.rows[0]).not.toHaveProperty('person');
  });

  it('rank lateness, leaving punctual people out', async () => {
    const r = await rows(hr, `/reports/lateness?${RANGE}`);
    expect(r.rows).toEqual([expect.objectContaining({ employeeId: expect.any(String), name: 'علي حسن', lateDays: 1, late: 30, longest: 30 })]);
  });

  it('refuse a period that is missing, reversed, or too long', async () => {
    for (const q of ['', '?from=2026-02-01&to=2026-01-01', '?from=2024-01-01&to=2026-01-01']) await as(hr).get(`/reports/attendance${q}`).expect(400);
  });
});

describe('access', () => {
  it('limits managers to their branch, and employees to themselves', async () => {
    expect((await rows(manager, `/reports/attendance?${RANGE}`)).total).toBe(3);
    expect((await rows(self, `/reports/attendance?${RANGE}&groupBy=employee`)).total).toBe(1);
    expect((await rows(manager, `/reports/penalties?${RANGE}`)).total).toBe(2);
    const other = await rows(manager, `/reports/attendance?${RANGE}&branchId=${b.id}`);
    expect(other.total).toBe(0);
    expect(other.subtitle).not.toContain('الإسكندرية');
  });

  it('shows employees approved penalties only, whatever they ask for', async () => {
    const r = await rows(self, `/reports/penalties?${RANGE}&status=PENDING`);
    expect(r.rows.map((x) => x.reason)).toEqual(['approved one']);
  });

  it('keeps the payroll sheet to HR, and open payslips from employees', async () => {
    await as(manager).get('/reports/payroll?month=2026-01').expect(403);
    await as(self).get('/reports/payroll?month=2026-01').expect(403);
    await as(self).get(`/reports/payslip/${slipId}`).expect(404);
    await prisma.payrollRun.updateMany({ data: { status: 'LOCKED' } });
    await binary(self, `/reports/payslip/${slipId}`).expect(200);
    const colleague = await createUser('EMPLOYEE', { employeeId: mona.id });
    await as(colleague).get(`/reports/payslip/${slipId}`).expect(404);
  });
});

describe('leave and payroll reports', () => {
  it('include leave that only overlaps the period', async () => {
    const r = await rows(hr, `/reports/leaves?${RANGE}`);
    expect(r.rows[0]).toMatchObject({ from: '2025-12-30', days: 3, status: 'معلق' });
    expect((await rows(hr, `/reports/leaves?${RANGE}&status=APPROVED`)).total).toBe(0);
  });

  it('break payroll down by kind, with totals', async () => {
    const r = await rows(hr, '/reports/payroll?month=2026-01&lang=en');
    expect(r.rows.find((x) => x.name === 'Ali Hassan')).toMatchObject({ base: 9000, allowances: 500, absence: 300.5, net: 9199.5 });
    expect(r.totals).toMatchObject({ base: 18000, net: 18399 });
    expect((await rows(hr, `/reports/payroll?month=2026-01&branchId=${a.id}`)).total).toBe(1);
  });
});

describe('files', () => {
  it('Excel holds real dates, numbers, and totals, and text is never a formula', async () => {
    const res = await binary(hr, `/reports/attendance?${RANGE}&lang=en&format=xlsx`).expect(200);
    expect(res.headers['content-disposition']).toContain('attendance-2026-01-01-2026-01-31.xlsx');
    const sheet = await readSheet(res.body);
    const head = sheet[2]!;
    expect(head.slice(0, 3)).toEqual(['Date', 'Code', 'Name']);
    expect(sheet[3]![0]).toEqual(new Date('2026-01-04'));
    expect(sheet.slice(3).map((r) => r[2])).toContain('=1+1');
    expect(sheet.at(-1)![0]).toBe('Total');
    // 23:50 as an Excel duration, which the reader returns as a time on Excel's day zero
    expect(sheet.at(-1)![head.indexOf('Hours worked')]).toEqual(new Date('1899-12-31T23:50:00Z'));
  });

  it('every report comes as a PDF in both languages', async () => {
    const paths = [`attendance?${RANGE}`, `attendance?${RANGE}&groupBy=employee`, `attendance?${RANGE}&groupBy=branch`, `lateness?${RANGE}`, `penalties?${RANGE}`, `leaves?${RANGE}`, 'payroll?month=2026-01'];
    for (const path of paths) {
      for (const lang of ['ar', 'en']) {
        const res = await binary(hr, `/reports/${path}&lang=${lang}&format=pdf`).expect(200).expect('content-type', /pdf/);
        expect(res.body.subarray(0, 5).toString()).toBe('%PDF-');
      }
    }
    expect(await prisma.auditLog.count({ where: { action: 'EXPORT' } })).toBe(2);
  });
});
