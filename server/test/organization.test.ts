import type { Branch, User } from '@prisma/client';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { as, createBranch, createEmployee, createUser, unique } from './helpers.js';

let hr: User, manager: User, admin: User, employee: User, mine: Branch, other: Branch;
beforeAll(async () => {
  [mine, other] = await Promise.all([createBranch(), createBranch()]);
  [hr, admin, employee, manager] = await Promise.all([
    createUser('HR_MANAGER'), createUser('SYSTEM_ADMIN'), createUser('EMPLOYEE'), createUser('BRANCH_MANAGER', { branchId: mine.id }),
  ]);
});

describe('branches', () => {
  it('supports the full life cycle and audits each step', async () => {
    const created = (await as(hr).post('/branches', { code: 'ALX', name: 'الإسكندرية', offDays: [6, 5, 5] }).expect(201)).body.data;
    expect(created).toMatchObject({ timezone: 'Africa/Cairo', workStart: '09:00', offDays: [5, 6], isActive: true });
    const updated = (await as(hr).put(`/branches/${created.id}`, { workStart: '08:30' }).expect(200)).body.data;
    expect(updated).toMatchObject({ workStart: '08:30', offDays: [5, 6], name: 'الإسكندرية' });
    await as(hr).delete(`/branches/${created.id}`).expect(204);
    await as(hr).get(`/branches/${created.id}`).expect(404);
    const log = await prisma.auditLog.findMany({ where: { entityId: created.id }, orderBy: { createdAt: 'asc' } });
    expect(log.map((l) => l.action)).toEqual(['CREATE', 'UPDATE', 'DELETE']);
    expect(log[1]!.before).toMatchObject({ workStart: '09:00' });
  });

  it('validates time, time zone, and days off', async () => {
    const base = { code: unique(), name: 'Bad' };
    await as(hr).post('/branches', { ...base, workStart: '25:00' }).expect(400);
    await as(hr).post('/branches', { ...base, timezone: 'Mars/Base' }).expect(400);
    await as(hr).post('/branches', { ...base, offDays: [7] }).expect(400);
  });

  it('refuses to delete a branch that is in use', async () => {
    await prisma.department.create({ data: { branchId: other.id, name: 'Ops' } });
    expect((await as(hr).delete(`/branches/${other.id}`).expect(409)).body.error.code).toBe('REFERENCE_CONFLICT');
  });

  it('shows a branch manager only their own branch, read-only', async () => {
    const res = await as(manager).get('/branches').expect(200);
    expect(res.body.data.map((b: Branch) => b.id)).toEqual([mine.id]);
    await as(manager).get(`/branches/${other.id}`).expect(404);
    await as(manager).put(`/branches/${mine.id}`, { name: 'Hacked' }).expect(403);
  });

  it('gives system admins names only, and employees nothing', async () => {
    await as(admin).get('/branches').expect(403);
    const res = await as(admin).get('/branch-options').expect(200);
    expect(Object.keys(res.body.data[0]).sort()).toEqual(['id', 'name', 'nameEn']);
    await as(employee).get('/branch-options').expect(403);
  });
});

describe('departments', () => {
  it('are unique within a branch, filterable, and scoped to the manager', async () => {
    const add = (branchId: string) => as(hr).post('/departments', { branchId, name: 'Sales' });
    await add(mine.id).expect(201);
    await add(other.id).expect(201);
    await add(mine.id).expect(409);
    expect((await as(hr).get(`/departments?branchId=${mine.id}`)).body.meta.total).toBe(1);
    const scoped = await as(manager).get(`/departments?branchId=${other.id}`).expect(200);
    expect(scoped.body.data).toEqual([]);
  });
});

describe('positions and grades', () => {
  it('cannot be deleted while an employee holds them', async () => {
    const position = await prisma.position.create({ data: { name: unique() } });
    await createEmployee({ positionId: position.id });
    await as(hr).delete(`/positions/${position.id}`).expect(409);
  });

  it('searches positions', async () => {
    await as(hr).post('/positions', { name: 'محاسب', nameEn: 'Accountant' }).expect(201);
    expect((await as(hr).get('/positions?search=account')).body.data).toHaveLength(1);
  });

  it('checks the salary band against stored values, and hides it from branch managers', async () => {
    const g = (await as(hr).post('/grades', { name: 'G1', level: 1, minSalary: 5000, maxSalary: 8000 }).expect(201)).body.data;
    expect((await as(hr).put(`/grades/${g.id}`, { maxSalary: 4000 }).expect(400)).body.error.code).toBe('INVALID_SALARY_BAND');
    const seen = (await as(manager).get(`/grades/${g.id}`).expect(200)).body.data;
    expect(seen.name).toBe('G1');
    expect(seen).not.toHaveProperty('minSalary');
  });
});
