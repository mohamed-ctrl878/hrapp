import type { Branch, Employee, LeaveType, User } from '@prisma/client';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { permissionInterval } from '../src/modules/attendance/engine.js';
import { as, createBranch, createEmployee, createUser, unique } from './helpers.js';

let hr: User, manager: User, branch: Branch, annual: LeaveType, unpaid: LeaveType;
const person = async (branchId = branch.id) => {
  const employee = await createEmployee({ branchId });
  return { employee, user: await createUser('EMPLOYEE', { employeeId: employee.id }) };
};
beforeAll(async () => {
  branch = await createBranch({ offDays: [5, 6] });
  hr = await createUser('HR_MANAGER');
  manager = await createUser('BRANCH_MANAGER', { branchId: branch.id });
  annual = await prisma.leaveType.create({ data: { name: 'سنوية', annualDays: 5 } });
  unpaid = await prisma.leaveType.create({ data: { name: 'بدون مرتب', isPaid: false } });
});
// 2026-01-04 is a Sunday; the 9th and 10th are the weekend.
const leave = (extra: object = {}) => ({ leaveTypeId: annual.id, startDate: '2026-01-04', endDate: '2026-01-06', ...extra });
const remaining = async (e: Employee, type = annual) =>
  (await as(hr).get(`/leave-balances/${e.id}?year=2026`)).body.data.find((b: { leaveType: LeaveType }) => b.leaveType.id === type.id).remaining;
const statusOn = async (e: Employee, d: string) => prisma.attendanceDay.findUnique({ where: { employeeId_date: { employeeId: e.id, date: new Date(d) } } });

describe('requesting leave', () => {
  it('counts work days only', async () => {
    const { user } = await person();
    const r = (await as(user).post('/leaves', leave({ startDate: '2026-01-08', endDate: '2026-01-11' })).expect(201)).body.data;
    expect(r).toMatchObject({ days: 2, status: 'PENDING' });
    expect((await as(user).post('/leaves', leave({ startDate: '2026-01-16', endDate: '2026-01-17' })).expect(400)).body.error.code).toBe('NO_WORK_DAYS');
  });

  it('rejects overlaps, too many days, and ranges across two years', async () => {
    const { user } = await person();
    await as(user).post('/leaves', leave()).expect(201);
    expect((await as(user).post('/leaves', leave({ startDate: '2026-01-06', endDate: '2026-01-07' })).expect(409)).body.error.code).toBe('LEAVE_OVERLAP');
    expect((await as(user).post('/leaves', leave({ startDate: '2026-02-01', endDate: '2026-02-12' })).expect(409)).body.error.code).toBe('INSUFFICIENT_BALANCE');
    await as(user).post('/leaves', leave({ startDate: '2026-12-30', endDate: '2027-01-03' })).expect(400);
  });

  it('is personal, except for HR', async () => {
    const [a, b] = [await person(), await person()];
    await as(a.user).post('/leaves', leave({ employeeId: b.employee.id })).expect(403);
    await as(hr).post('/leaves', leave()).expect(400);
    await as(hr).post('/leaves', leave({ employeeId: b.employee.id })).expect(201);
    expect((await as(a.user).get('/leaves')).body.data).toEqual([]);
  });

  it('notifies the approvers', async () => {
    const { user, employee } = await person();
    await as(user).post('/leaves', leave()).expect(201);
    const n = await prisma.notification.findFirst({ where: { userId: manager.id, type: 'LEAVE_REQUESTED', data: { path: ['employee'], equals: employee.name } } });
    expect(n).not.toBeNull();
  });
});

describe('deciding', () => {
  it('approval spends the balance and marks attendance; cancelling undoes both', async () => {
    const { user, employee } = await person();
    const { id } = (await as(user).post('/leaves', leave())).body.data;
    expect(await remaining(employee)).toBe(5);
    await as(user).post(`/leaves/${id}/approve`).expect(403);
    await as(manager).post(`/leaves/${id}/approve`).expect(200);
    expect(await remaining(employee)).toBe(2);
    expect(await statusOn(employee, '2026-01-05')).toMatchObject({ status: 'LEAVE', unpaidLeave: false });
    expect(await prisma.notification.count({ where: { userId: user.id, type: 'LEAVE_APPROVED' } })).toBe(1);

    expect((await as(hr).post(`/leaves/${id}/reject`).expect(409)).body.error.code).toBe('ALREADY_DECIDED');
    await as(user).post(`/leaves/${id}/cancel`).expect(409);
    await as(manager).post(`/leaves/${id}/cancel`).expect(200);
    expect(await remaining(employee)).toBe(5);
    expect(await statusOn(employee, '2026-01-05')).toMatchObject({ status: 'ABSENT' });
  });

  it('spends the balance once when two managers approve together', async () => {
    const { user, employee } = await person();
    const { id } = (await as(user).post('/leaves', leave())).body.data;
    const codes = (await Promise.all([as(hr).post(`/leaves/${id}/approve`), as(manager).post(`/leaves/${id}/approve`)])).map((r) => r.status).sort();
    expect(codes).toEqual([200, 409]);
    expect(await remaining(employee)).toBe(2);
  });

  it('checks the balance again on approval', async () => {
    const { user, employee } = await person();
    const a = (await as(user).post('/leaves', leave())).body.data;
    const b = (await as(user).post('/leaves', leave({ startDate: '2026-01-11', endDate: '2026-01-13' }))).body.data;
    await as(hr).post(`/leaves/${a.id}/approve`).expect(200);
    await as(hr).post(`/leaves/${b.id}/approve`).expect(409);
    await as(hr).put(`/leave-balances/${employee.id}`, { leaveTypeId: annual.id, year: 2026, entitled: 10 }).expect(200);
    await as(hr).post(`/leaves/${b.id}/approve`).expect(200);
    expect(await remaining(employee)).toBe(4);
  });

  it('marks unpaid leave for payroll, without a limit', async () => {
    const { user, employee } = await person();
    const { id } = (await as(user).post('/leaves', leave({ leaveTypeId: unpaid.id, endDate: '2026-01-22' })).expect(201)).body.data;
    await as(hr).post(`/leaves/${id}/approve`).expect(200);
    expect(await statusOn(employee, '2026-01-20')).toMatchObject({ status: 'LEAVE', unpaidLeave: true });
    expect(await remaining(employee, unpaid)).toBeNull();
  });

  it('keeps managers to their branch, and away from their own requests', async () => {
    const far = await person((await createBranch()).id);
    const { id } = (await as(far.user).post('/leaves', leave())).body.data;
    await as(manager).post(`/leaves/${id}/approve`).expect(404);
    const boss = await createEmployee({ branchId: branch.id });
    const account = await createUser('BRANCH_MANAGER', { branchId: branch.id, employeeId: boss.id });
    const own = (await as(account).post('/leaves', leave()).expect(201)).body.data;
    expect((await as(account).post(`/leaves/${own.id}/approve`).expect(403)).body.error.code).toBe('OWN_REQUEST');
    await as(account).post(`/leaves/${own.id}/cancel`).expect(200);
  });

  it('lets an employee withdraw a pending request', async () => {
    const { user } = await person();
    const { id } = (await as(user).post('/leaves', leave())).body.data;
    await as(user).post(`/leaves/${id}/cancel`).expect(200);
    await as(user).post('/leaves', leave()).expect(201);
  });
});

describe('permissions', () => {
  it('excuse a late arrival once approved', async () => {
    const { user, employee } = await person();
    await as(hr).post('/attendance/manual', { employeeId: employee.id, date: '2026-01-05', checkIn: '11:00', checkOut: '17:00', reason: 'Test' }).expect(201);
    expect(await statusOn(employee, '2026-01-05')).toMatchObject({ status: 'LATE', lateMinutes: 120 });
    const { id } = (await as(user).post('/permissions', { date: '2026-01-05', fromTime: '09:00', toTime: '11:00' }).expect(201)).body.data;
    await as(manager).post(`/permissions/${id}/approve`).expect(200);
    expect(await statusOn(employee, '2026-01-05')).toMatchObject({ status: 'PRESENT', lateMinutes: 0 });
    await as(manager).post(`/permissions/${id}/cancel`).expect(200);
    expect(await statusOn(employee, '2026-01-05')).toMatchObject({ status: 'LATE' });
  });

  it('last up to four hours and cannot overlap', async () => {
    const { user } = await person();
    const ask = (fromTime: string, toTime: string) => as(user).post('/permissions', { date: '2026-01-05', fromTime, toTime });
    await ask('09:00', '14:00').expect(400);
    await ask('09:00', '09:00').expect(400);
    await ask('09:00', '11:00').expect(201);
    await ask('10:00', '12:00').expect(409);
    await ask('11:00', '12:00').expect(201);
  });

  it('fall on the next morning during a night shift', () => {
    const plan = { type: 'WORK' as const, shift: { id: null, name: null, nameEn: null, startTime: '22:00', endTime: '06:00', graceMinutes: 0, breakMinutes: 0 } };
    const date = new Date('2026-01-05');
    expect(permissionInterval(date, { fromTime: '04:00', toTime: '06:00' }, plan, 'Africa/Cairo').start).toEqual(new Date('2026-01-06T02:00:00Z'));
    expect(permissionInterval(date, { fromTime: '23:00', toTime: '01:00' }, plan, 'Africa/Cairo')).toEqual({ start: new Date('2026-01-05T21:00:00Z'), end: new Date('2026-01-05T23:00:00Z') });
  });
});

describe('leave types', () => {
  it('are managed by HR and cannot be deleted once used', async () => {
    await as(manager).post('/leave-types', { name: unique() }).expect(403);
    await as(hr).delete(`/leave-types/${annual.id}`).expect(409);
    await as(hr).put(`/leave-types/${annual.id}`, { isActive: false }).expect(200);
    const { user } = await person();
    await as(user).post('/leaves', leave()).expect(400);
  });
});
