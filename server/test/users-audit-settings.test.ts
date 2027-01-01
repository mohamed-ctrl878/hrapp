import type { User } from '@prisma/client';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { PERMISSIONS, permissionsOf } from '../src/lib/rbac.js';
import { as, createUser, unique } from './helpers.js';

let admin: User, hr: User;
beforeAll(async () => {
  [admin, hr] = await Promise.all([createUser('SYSTEM_ADMIN'), createUser('HR_MANAGER')]);
});
const payload = (extra: object = {}) => ({ email: `${unique()}@test.local`, name: 'New User', role: 'HR_MANAGER', password: 'long-enough-password', ...extra });

describe('RBAC matrix', () => {
  it('keeps system admins away from pay and employee data', () => {
    const p = Object.keys(permissionsOf('SYSTEM_ADMIN'));
    expect(p.filter((k) => /^(employees|payroll|payslips|attendance|leaves|penalties|reports)/.test(k))).toEqual([]);
  });
  it('never gives a branch manager organisation-wide reach, or any pay access', () => {
    expect(Object.values(permissionsOf('BRANCH_MANAGER'))).not.toContain('all');
    expect(permissionsOf('BRANCH_MANAGER')).not.toHaveProperty('payroll.manage');
    expect(permissionsOf('BRANCH_MANAGER')).not.toHaveProperty('payslips.read');
  });
  it('limits employees to their own data', () => {
    expect(new Set(Object.values(permissionsOf('EMPLOYEE')))).toEqual(new Set(['self']));
    expect(PERMISSIONS['attendance.write']).not.toHaveProperty('EMPLOYEE');
  });
});

describe('users', () => {
  it('is closed to everyone except system admins', async () => {
    for (const role of ['HR_MANAGER', 'EMPLOYEE', 'BRANCH_MANAGER'] as const) {
      await as(await createUser(role)).get('/users').expect(403);
    }
  });

  it('creates a user, hides the hash, and audits without secrets', async () => {
    const res = await as(admin).post('/users', payload()).expect(201);
    expect(res.body.data).not.toHaveProperty('passwordHash');
    const log = await prisma.auditLog.findFirstOrThrow({ where: { entity: 'User', entityId: res.body.data.id } });
    expect(log.action).toBe('CREATE');
    expect(JSON.stringify(log)).not.toMatch(/password|argon2/i);
  });

  it('rejects duplicates, weak passwords, and branch managers without a branch', async () => {
    const body = payload();
    await as(admin).post('/users', body).expect(201);
    expect((await as(admin).post('/users', body).expect(409)).body.error.code).toBe('DUPLICATE');
    await as(admin).post('/users', payload({ password: 'short' })).expect(400);
    expect((await as(admin).post('/users', payload({ role: 'BRANCH_MANAGER' })).expect(400)).body.error.code).toBe('BRANCH_REQUIRED');
  });

  it('stops an admin from locking themselves out', async () => {
    await as(admin).put(`/users/${admin.id}`, { isActive: false }).expect(400);
    await as(admin).put(`/users/${admin.id}`, { role: 'EMPLOYEE' }).expect(400);
  });

  it('leaves omitted fields alone on update', async () => {
    const u = (await as(admin).post('/users', payload({ language: 'en' }))).body.data;
    await as(admin).put(`/users/${u.id}`, { isActive: false }).expect(200);
    const after = (await as(admin).put(`/users/${u.id}`, { name: 'Renamed' }).expect(200)).body.data;
    expect(after).toMatchObject({ name: 'Renamed', language: 'en', isActive: false });
  });

  it('searches and paginates', async () => {
    const res = await as(admin).get('/users?search=renamed&pageSize=1').expect(200);
    expect(res.body.meta).toMatchObject({ total: 1, pageSize: 1 });
    await as(admin).get('/users?pageSize=1000').expect(400);
  });
});

describe('settings', () => {
  it('starts from defaults and merges partial updates', async () => {
    expect((await as(admin).get('/settings').expect(200)).body.data.overtimeRate).toBe(1.5);
    await as(admin).put('/settings', { overtimeRate: 2 }).expect(200);
    await as(admin).put('/settings', { payrollDaysPerMonth: 26 }).expect(200);
    expect((await as(admin).get('/settings')).body.data).toMatchObject({ overtimeRate: 2, payrollDaysPerMonth: 26 });
    await as(admin).put('/settings', { unknownRule: 1 }).expect(400);
    await as(hr).get('/settings').expect(403);
  });
});

describe('audit log', () => {
  it('shows pay values to HR and redacts them for system admins', async () => {
    await prisma.auditLog.create({ data: { userName: 'x', action: 'UPDATE', entity: 'EmployeeSalary', entityId: 'e1', after: { baseSalary: 9000 } } });
    const asHr = await as(hr).get('/audit-logs?entity=EmployeeSalary').expect(200);
    expect(asHr.body.data[0].after.baseSalary).toBe(9000);
    const asAdmin = await as(admin).get('/audit-logs?entity=EmployeeSalary').expect(200);
    expect(asAdmin.body.data[0]).toMatchObject({ after: null, redacted: true });
    await as(await createUser('EMPLOYEE')).get('/audit-logs').expect(403);
  });
});
