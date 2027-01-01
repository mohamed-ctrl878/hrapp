import type { Branch, Employee, Shift, User } from '@prisma/client';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { as, createBranch, createEmployee, createUser } from './helpers.js';

let hr: User, manager: User, self: User, mine: Branch, other: Branch, employee: Employee, outsider: Employee, shared: Shift;
beforeAll(async () => {
  [mine, other] = await Promise.all([createBranch({ offDays: [5] }), createBranch()]);
  employee = await createEmployee({ branchId: mine.id });
  outsider = await createEmployee({ branchId: other.id });
  hr = await createUser('HR_MANAGER');
  manager = await createUser('BRANCH_MANAGER', { branchId: mine.id });
  self = await createUser('EMPLOYEE', { employeeId: employee.id });
  shared = await prisma.shift.create({ data: { name: 'Shared', startTime: '08:00', endTime: '16:00' } });
});

describe('shifts', () => {
  it('accepts night shifts, and rejects empty ones and oversized breaks', async () => {
    await as(hr).post('/shifts', { name: 'Night', startTime: '22:00', endTime: '06:00', graceMinutes: 15, breakMinutes: 60 }).expect(201);
    await as(hr).post('/shifts', { name: 'Zero', startTime: '08:00', endTime: '08:00' }).expect(400);
    await as(hr).post('/shifts', { name: 'Lazy', startTime: '22:00', endTime: '06:00', breakMinutes: 480 }).expect(400);
  });

  it('lets a branch manager use shared shifts but change only their own', async () => {
    const own = (await as(manager).post('/shifts', { name: 'Ours', startTime: '10:00', endTime: '18:00', branchId: mine.id }).expect(201)).body.data;
    await as(manager).post('/shifts', { name: 'Global', startTime: '10:00', endTime: '18:00' }).expect(403);
    await as(manager).post('/shifts', { name: 'Theirs', startTime: '10:00', endTime: '18:00', branchId: other.id }).expect(403);
    const seen = (await as(manager).get('/shifts').expect(200)).body.data.map((s: Shift) => s.id);
    expect(seen).toEqual(expect.arrayContaining([own.id, shared.id]));
    await as(manager).put(`/shifts/${shared.id}`, { name: 'Changed' }).expect(404);
    await as(manager).put(`/shifts/${own.id}`, { branchId: null }).expect(403);
  });
});

describe('assignments', () => {
  const body = (extra: object) => ({ startDate: '2026-01-04', steps: [{ shiftId: shared.id, days: 7 }], ...extra });

  it('assigns to an employee, with the branch days off by default, and blocks deleting the shift', async () => {
    const a = (await as(manager).post('/schedules/assign', body({ employeeId: employee.id })).expect(201)).body.data;
    expect(a.offDays).toEqual([5]);
    await as(hr).delete(`/shifts/${shared.id}`).expect(409);
    const plan = (await as(self).get(`/schedules/plan/${employee.id}?from=2026-01-08&to=2026-01-09`).expect(200)).body.data;
    expect(plan).toEqual([{ date: '2026-01-08', type: 'WORK', shift: expect.objectContaining({ id: shared.id }) }, { date: '2026-01-09', type: 'OFF' }]);
    await as(manager).delete(`/schedules/${a.id}`).expect(204);
  });

  it('assigns to a whole department', async () => {
    const d = await prisma.department.create({ data: { branchId: mine.id, name: 'Ops' } });
    const member = await createEmployee({ branchId: mine.id, departmentId: d.id });
    await as(hr).post('/schedules/assign', body({ departmentId: d.id, offDays: [] })).expect(201);
    const plan = (await as(hr).get(`/schedules/plan/${member.id}?from=2026-01-09&to=2026-01-09`)).body.data;
    expect(plan[0].shift.id).toBe(shared.id);
  });

  it('needs exactly one target, a working step, and a shift the branch can use', async () => {
    await as(hr).post('/schedules/assign', body({})).expect(400);
    await as(hr).post('/schedules/assign', body({ employeeId: employee.id, steps: [{ shiftId: null, days: 7 }] })).expect(400);
    const foreign = await prisma.shift.create({ data: { name: 'F', startTime: '08:00', endTime: '16:00', branchId: other.id } });
    const res = await as(hr).post('/schedules/assign', body({ employeeId: employee.id, steps: [{ shiftId: foreign.id, days: 7 }] })).expect(400);
    expect(res.body.error.code).toBe('SHIFT_NOT_AVAILABLE');
  });

  it('keeps managers and employees inside their scope', async () => {
    await as(manager).post('/schedules/assign', body({ employeeId: outsider.id })).expect(404);
    const d = await prisma.department.create({ data: { branchId: other.id, name: 'Far' } });
    await as(manager).post('/schedules/assign', body({ departmentId: d.id })).expect(403);
    await as(self).get(`/schedules/plan/${outsider.id}`).expect(404);
    await as(self).post('/schedules/assign', body({ employeeId: employee.id })).expect(403);
  });
});

it('holidays show up in the plan', async () => {
  await as(hr).post('/holidays', { name: 'Eid', startDate: '2026-03-20', endDate: '2026-03-19' }).expect(400);
  await as(hr).post('/holidays', { name: 'عيد الفطر', startDate: '2026-03-20', endDate: '2026-03-22' }).expect(201);
  const plan = (await as(hr).get(`/schedules/plan/${employee.id}?from=2026-03-22&to=2026-03-22`)).body.data;
  expect(plan[0]).toMatchObject({ type: 'HOLIDAY', holiday: { name: 'عيد الفطر' } });
});
