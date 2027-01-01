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

  it('can leave a mistaken device punch out, and take it back', async () => {
    const e = await createEmployee({ branchId: mine.id });
    const at = (time: string) => prisma.attendancePunch.create({ data: { employeeId: e.id, timestamp: new Date(`${date}T${time}Z`), source: 'DEVICE' } });
    await at('07:00:00');
    await at('15:00:00');
    const mistake = await at('17:30:00'); // walked past the device after leaving
    await recomputeWhere({ id: e.id }, new Date(date), new Date(date));
    expect(await dayOf(e.id)).toMatchObject({ checkOut: mistake.timestamp, overtimeMinutes: 150 });

    const path = `/attendance/punches/${mistake.id}`;
    await as(hr).post(`${path}/exclude`, {}).expect(400);
    await as(self).post(`${path}/exclude`, { reason: 'Not mine' }).expect(403);
    await as(hr).post(`${path}/exclude`, { reason: 'Walked past' }).expect(200);
    expect(await dayOf(e.id)).toMatchObject({ status: 'PRESENT', checkOut: new Date(`${date}T15:00:00Z`), overtimeMinutes: 0 });
    // recalculating does not bring it back, and the record is still there to see
    await as(hr).post('/attendance/recalculate', { from: date, to: date }).expect(200);
    expect((await dayOf(e.id))?.overtimeMinutes).toBe(0);
    const punches = (await as(hr).get(`/attendance/punches?employeeId=${e.id}&date=${date}`)).body.data;
    expect(punches[2]).toMatchObject({ id: mistake.id, excludeReason: 'Walked past', excludedById: hr.id });
    expect(await prisma.auditLog.count({ where: { action: 'EXCLUDE_PUNCH', entityId: e.id } })).toBe(1);

    await as(manager).post(`${path}/restore`).expect(200);
    expect((await dayOf(e.id))?.overtimeMinutes).toBe(150);
  });

  it('refuses to exclude outside the branch, on oneself, or in a locked month', async () => {
    const boss = await createEmployee({ branchId: mine.id });
    const account = await createUser('BRANCH_MANAGER', { branchId: mine.id, employeeId: boss.id });
    const at = (employeeId: string, t: string) => prisma.attendancePunch.create({ data: { employeeId, timestamp: new Date(t), source: 'DEVICE' } });
    const exclude = (u: User, id: string) => as(u).post(`/attendance/punches/${id}/exclude`, { reason: 'Mistake' });
    await exclude(manager, (await at(outsider.id, '2026-01-05T07:00:00Z')).id).expect(404);
    expect((await exclude(account, (await at(boss.id, '2026-01-05T07:00:00Z')).id).expect(400)).body.error.code).toBe('OWN_ATTENDANCE');
    const run = await prisma.payrollRun.create({ data: { month: new Date('2025-11-01'), status: 'LOCKED' } });
    expect((await exclude(hr, (await at(boss.id, '2025-11-05T07:00:00Z')).id).expect(409)).body.error.code).toBe('MONTH_LOCKED');
    await prisma.payrollRun.delete({ where: { id: run.id } });
  });

  it('treats punches as repeats for as long as the setting says', async () => {
    const e = await createEmployee({ branchId: mine.id });
    for (const t of ['07:00:00', '07:20:00']) await prisma.attendancePunch.create({ data: { employeeId: e.id, timestamp: new Date(`${date}T${t}Z`), source: 'DEVICE' } });
    const admin = await createUser('SYSTEM_ADMIN');
    const checkOutWith = async (duplicatePunchMinutes: number) => {
      await as(admin).put('/settings', { duplicatePunchMinutes }).expect(200);
      await recomputeWhere({ id: e.id }, new Date(date), new Date(date));
      return (await dayOf(e.id))?.checkOut;
    };
    expect(await checkOutWith(30)).toBeNull();
    expect(await checkOutWith(5)).toEqual(new Date(`${date}T07:20:00Z`));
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
