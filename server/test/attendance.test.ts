import type { Branch, Employee, User } from '@prisma/client';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { recomputeWhere } from '../src/modules/attendance/service.js';
import { as, createBranch, createEmployee, createUser } from './helpers.js';

let hr: User, manager: User, self: User, mine: Branch, other: Branch, employee: Employee, outsider: Employee;
beforeAll(async () => {
  [mine, other] = await Promise.all([createBranch({ offDays: [5] }), createBranch()]);
  employee = await createEmployee({ branchId: mine.id });
  outsider = await createEmployee({ branchId: other.id });
  hr = await createUser('HR_MANAGER');
  manager = await createUser('BRANCH_MANAGER', { branchId: mine.id });
  self = await createUser('EMPLOYEE', { employeeId: employee.id });
});
const date = '2026-01-05'; // Monday
const manual = (extra: object = {}) => ({ employeeId: employee.id, date, checkIn: '09:00', checkOut: '17:00', reason: 'Forgot the card', ...extra });
const dayOf = async (id: string, d = date) => prisma.attendanceDay.findUnique({ where: { employeeId_date: { employeeId: id, date: new Date(d) } } });

describe('manual entries', () => {
  it('need a reason, are audited, and update the day', async () => {
    await as(hr).post('/attendance/manual', manual({ reason: '' })).expect(400);
    await as(hr).post('/attendance/manual', manual({ checkIn: null, checkOut: null })).expect(400);
    await as(hr).post('/attendance/manual', manual({ checkIn: '09:40' })).expect(201);
    expect(await dayOf(employee.id)).toMatchObject({ status: 'LATE', lateMinutes: 40, checkIn: new Date('2026-01-05T07:40:00Z') });
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'MANUAL_PUNCH', entityId: employee.id } });
    expect(log.after).toMatchObject({ reason: 'Forgot the card' });
  });

  it('can be removed, which recalculates the day', async () => {
    const punches = (await as(self).get(`/attendance/punches?employeeId=${employee.id}&date=${date}`).expect(200)).body.data;
    expect(punches).toHaveLength(2);
    for (const p of punches) await as(hr).delete(`/attendance/punches/${p.id}`).expect(204);
    expect(await dayOf(employee.id)).toMatchObject({ status: 'ABSENT' });
  });

  it('never lets device records be deleted', async () => {
    const p = await prisma.attendancePunch.create({ data: { employeeId: employee.id, timestamp: new Date('2026-02-02T07:00:00Z'), source: 'DEVICE' } });
    expect((await as(hr).delete(`/attendance/punches/${p.id}`).expect(409)).body.error.code).toBe('DEVICE_PUNCH');
  });

  it('puts a lone check-out of a night shift on the next morning', async () => {
    const night = await createEmployee({ branchId: mine.id });
    const shift = await prisma.shift.create({ data: { name: 'Night', startTime: '22:00', endTime: '06:00' } });
    await as(hr).post('/schedules/assign', { employeeId: night.id, startDate: '2026-01-01', offDays: [], steps: [{ shiftId: shift.id, days: 7 }] }).expect(201);
    await as(hr).post('/attendance/manual', manual({ employeeId: night.id, checkIn: '22:00', checkOut: null })).expect(201);
    await as(hr).post('/attendance/manual', manual({ employeeId: night.id, checkIn: null, checkOut: '06:00' })).expect(201);
    expect(await dayOf(night.id)).toMatchObject({ status: 'PRESENT', workedMinutes: 480, checkOut: new Date('2026-01-06T04:00:00Z') });
    // and the shift can no longer change under that history
    expect((await as(hr).put(`/shifts/${shift.id}`, { startTime: '21:00' }).expect(409)).body.error.code).toBe('SHIFT_IN_USE');
    await as(hr).put(`/shifts/${shift.id}`, { name: 'Late night' }).expect(200);
  });

  it('rejects the future, other branches, and a manager’s own record', async () => {
    await as(hr).post('/attendance/manual', manual({ date: '2099-01-01' })).expect(400);
    await as(manager).post('/attendance/manual', manual({ employeeId: outsider.id })).expect(404);
    await as(self).post('/attendance/manual', manual()).expect(403);
    const boss = await createEmployee({ branchId: mine.id });
    const account = await createUser('BRANCH_MANAGER', { branchId: mine.id, employeeId: boss.id });
    expect((await as(account).post('/attendance/manual', manual({ employeeId: boss.id })).expect(400)).body.error.code).toBe('OWN_ATTENDANCE');
  });
});

describe('recalculation', () => {
  it('fills absences and days off, respects hire and end dates, and can be repeated', async () => {
    const e = await createEmployee({ branchId: mine.id, hireDate: new Date('2026-01-07'), terminationDate: new Date('2026-01-10') });
    const run = () => recomputeWhere({ id: e.id }, new Date('2026-01-05'), new Date('2026-01-12'));
    await run();
    await Promise.all([run(), run()]);
    const days = await prisma.attendanceDay.findMany({ where: { employeeId: e.id }, orderBy: { date: 'asc' } });
    expect(days.map((d) => [d.date.toISOString().slice(8, 10), d.status])).toEqual([['07', 'ABSENT'], ['08', 'ABSENT'], ['09', 'DAY_OFF'], ['10', 'ABSENT']]);
  });

  it('follows a holiday added or removed later', async () => {
    const at = async () => (await dayOf(outsider.id, '2026-01-07'))?.status;
    await as(hr).post('/attendance/recalculate', { from: '2026-01-07', to: '2026-01-07' }).expect(200);
    expect(await at()).toBe('ABSENT');
    const h = (await as(hr).post('/holidays', { name: 'Christmas', startDate: '2026-01-07', endDate: '2026-01-07' }).expect(201)).body.data;
    expect(await at()).toBe('HOLIDAY');
    await as(hr).delete(`/holidays/${h.id}`).expect(204);
    expect(await at()).toBe('ABSENT');
  });
});

describe('reading', () => {
  it('filters by date, status, and branch, inside the caller’s scope', async () => {
    const q = `from=2026-01-05&to=2026-01-08`;
    const all = (await as(hr).get(`/attendance?${q}&pageSize=100`).expect(200)).body.data;
    expect(new Set(all.map((d: { employee: { branch: Branch } }) => d.employee.branch.id)).size).toBe(2);
    const scoped = (await as(manager).get(`/attendance?${q}&pageSize=100`)).body.data;
    expect(new Set(scoped.map((d: { employee: { branch: Branch } }) => d.employee.branch.id))).toEqual(new Set([mine.id]));
    expect((await as(hr).get(`/attendance?${q}&status=LEAVE`)).body.data).toEqual([]);
    expect((await as(self).get(`/attendance?${q}&employeeId=${outsider.id}`)).body.data).toEqual([]);
    await as(hr).get('/attendance?from=2026-02-01&to=2026-01-01').expect(400);
  });

  it('returns an employee’s days with totals', async () => {
    await as(hr).post('/attendance/manual', manual({ date: '2026-01-06', checkIn: '10:00' })).expect(201);
    const { data } = (await as(self).get(`/employees/${employee.id}/attendance?from=2026-01-05&to=2026-01-06`).expect(200)).body;
    expect(data.totals).toMatchObject({ days: { LATE: 1, ABSENT: 1 }, lateMinutes: 60, workedMinutes: 420 });
    expect(data.days).toHaveLength(2);
    await as(self).get(`/employees/${outsider.id}/attendance`).expect(404);
  });

  it('summarises one day', async () => {
    const { data } = (await as(manager).get(`/attendance/daily-summary?date=2026-01-06`).expect(200)).body;
    expect(data.days.LATE).toBe(1);
  });
});
