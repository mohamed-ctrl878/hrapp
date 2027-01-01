import type { AttendanceStatus, Branch, Department, User } from '@prisma/client';
import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config.js';
import { addDays, todayIn } from '../src/lib/dates.js';
import { prisma } from '../src/lib/prisma.js';
import { as, createBranch, createEmployee, createUser } from './helpers.js';

let cairo: Branch, alex: Branch, sales: Department, hr: User, manager: User;
const today = todayIn(config.DEFAULT_TIMEZONE);

beforeAll(async () => {
  [cairo, alex] = await Promise.all([createBranch(), createBranch()]);
  sales = await prisma.department.create({ data: { name: 'Sales', branchId: cairo.id } });
  hr = await createUser('HR_MANAGER');
  manager = await createUser('BRANCH_MANAGER', { branchId: alex.id });
  const add = async (branch: Branch, status?: AttendanceStatus, lateMinutes = 0, extra = {}) => {
    const e = await createEmployee({ branchId: branch.id, ...extra });
    if (status) await prisma.attendanceDay.create({ data: { employeeId: e.id, date: today, status, lateMinutes } });
    return e;
  };
  const first = await add(cairo, 'PRESENT', 0, { departmentId: sales.id });
  await add(cairo, 'LATE', 15, { departmentId: sales.id });
  await add(cairo, 'ABSENT');
  await add(cairo, 'LEAVE');
  await add(cairo, 'DAY_OFF');
  await add(cairo); // the shift has not started yet
  await add(cairo, undefined, 0, { status: 'TERMINATED' });
  await add(cairo, undefined, 0, { hireDate: addDays(today, 5) });
  const other = await add(alex, 'EARLY_LEAVE');
  await prisma.attendanceDay.create({ data: { employeeId: first.id, date: addDays(today, -3), status: 'ABSENT' } });

  const type = await prisma.leaveType.create({ data: { name: 'L' } });
  const leave = { leaveTypeId: type.id, startDate: today, endDate: today, days: 1, requestedById: hr.id };
  await prisma.leaveRequest.create({ data: { ...leave, employeeId: first.id } });
  await prisma.leaveRequest.create({ data: { ...leave, employeeId: first.id, status: 'APPROVED' } });
  const penaltyType = await prisma.penaltyType.create({ data: { name: 'P', method: 'WARNING' } });
  await prisma.penalty.create({ data: { employeeId: other.id, penaltyTypeId: penaltyType.id, date: today, reason: 'x', method: 'WARNING', value: 0, requestedById: hr.id } });
  await prisma.device.createMany({ data: [
    { branchId: cairo.id, name: 'Off', ip: '10.0.0.1' }, { branchId: cairo.id, name: 'On', ip: '10.0.0.2', isOnline: true }, { branchId: cairo.id, name: 'Retired', ip: '10.0.0.3', isActive: false },
  ] });
});

describe('GET /dashboard/kpis', () => {
  it('counts today across the company', async () => {
    const { data } = (await as(hr).get('/dashboard/kpis').expect(200)).body;
    // 3 of the 4 people expected today came; leave, days off, and later shifts do not count against anyone
    expect(data.totals).toEqual({ employees: 7, present: 3, late: 1, absent: 1, onLeave: 1, attendanceRate: 75 });
    expect(data.branches.map((b: { id: string; employees: number; attendanceRate: number }) => [b.id, b.employees, b.attendanceRate])).toEqual([[cairo.id, 6, 66.7], [alex.id, 1, 100]]);
    expect(data.departments).toContainEqual(expect.objectContaining({ id: sales.id, branch: { name: cairo.name, nameEn: null }, employees: 2, present: 2, late: 1, attendanceRate: 100 }));
    expect(data.departments).toContainEqual(expect.objectContaining({ id: null, employees: 5 }));
  });

  it('lists what needs attention', async () => {
    const { alerts } = (await as(hr).get('/dashboard/kpis')).body.data;
    expect(alerts.offlineDevices.map((d: { name: string }) => d.name)).toEqual(['Off']);
    expect(alerts).toMatchObject({ pendingLeaves: 1, pendingPermissions: 0, pendingPenalties: 1 });
  });

  it('shows 14 days, with no rate where nobody was expected', async () => {
    const { trend } = (await as(hr).get('/dashboard/kpis')).body.data;
    expect(trend).toHaveLength(14);
    expect(trend.at(-1)).toMatchObject({ present: 3, absent: 1, attendanceRate: 75 });
    expect(trend.at(-4)).toMatchObject({ absent: 1, attendanceRate: 0 });
    expect(trend[0].attendanceRate).toBeNull();
  });

  it('keeps managers to their branch, also through the cache', async () => {
    const mine = (await as(manager).get('/dashboard/kpis').expect(200)).body.data;
    expect(mine.totals.employees).toBe(1);
    expect(mine.branches.map((b: Branch) => b.id)).toEqual([alex.id]);
    expect(mine.alerts).toMatchObject({ offlineDevices: [], pendingLeaves: 0, pendingPenalties: 1 });
    await as(manager).get(`/dashboard/kpis?branchId=${cairo.id}`).expect(403);
    expect((await as(hr).get(`/dashboard/kpis?branchId=${cairo.id}`).expect(200)).body.data.totals.employees).toBe(6);
  });

  it('is closed to employees and system administrators', async () => {
    const employee = await createEmployee();
    await as(await createUser('EMPLOYEE', { employeeId: employee.id })).get('/dashboard/kpis').expect(403);
    await as(await createUser('SYSTEM_ADMIN')).get('/dashboard/kpis').expect(403);
  });
});
