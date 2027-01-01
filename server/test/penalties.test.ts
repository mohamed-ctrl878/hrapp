import type { Branch, Employee, PenaltyType, User } from '@prisma/client';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { splitInstallments } from '../src/modules/penalties/service.js';
import { as, createBranch, createEmployee, createUser } from './helpers.js';

let hr: User, admin: User, manager: User, self: User, branch: Branch, employee: Employee, day: PenaltyType, warning: PenaltyType;
beforeAll(async () => {
  branch = await createBranch();
  employee = await createEmployee({ branchId: branch.id });
  hr = await createUser('HR_MANAGER');
  admin = await createUser('SYSTEM_ADMIN');
  manager = await createUser('BRANCH_MANAGER', { branchId: branch.id });
  self = await createUser('EMPLOYEE', { employeeId: employee.id });
  day = await prisma.penaltyType.create({ data: { name: 'خصم يوم', method: 'DAYS', value: 1 } });
  warning = await prisma.penaltyType.create({ data: { name: 'إنذار', method: 'WARNING' } });
});
const body = (extra: object = {}) => ({ employeeId: employee.id, penaltyTypeId: day.id, date: '2026-01-05', reason: 'Left without notice', ...extra });
const create = async (user = hr, extra = {}) => (await as(user).post('/penalties', body(extra)).expect(201)).body.data;

describe('catalogue', () => {
  it('checks that values fit the method', async () => {
    const add = (b: object) => as(hr).post('/penalty-types', { name: 'x'.repeat(5), ...b });
    await add({ method: 'WARNING', value: 5 }).expect(400);
    await add({ method: 'DAYS', value: 0 }).expect(400);
    await add({ method: 'DAYS', value: 31 }).expect(400);
    await add({ method: 'FIXED', value: 250.5 }).expect(201);
    await as(manager).post('/penalty-types', { name: 'Mine', method: 'WARNING' }).expect(403);
  });
});

describe('penalties', () => {
  it('copy the value from the type, so later changes do not reach them', async () => {
    const p = await create();
    expect(p).toMatchObject({ status: 'PENDING', method: 'DAYS', value: '1' });
    await as(hr).put(`/penalty-types/${day.id}`, { value: 2 }).expect(200);
    expect((await prisma.penalty.findUniqueOrThrow({ where: { id: p.id } })).value.toNumber()).toBe(1);
    await as(hr).put(`/penalty-types/${day.id}`, { value: 1 }).expect(200);
    expect(await create(hr, { value: 0.5 })).toMatchObject({ value: '0.5' });
    await as(hr).post('/penalties', body({ penaltyTypeId: warning.id, value: 3 })).expect(400);
    await as(hr).post('/penalties', body({ date: '2099-01-01' })).expect(400);
  });

  it('reach the employee only after approval', async () => {
    const p = await create(manager);
    const seen = async () => (await as(self).get('/penalties').expect(200)).body.data.map((x: { id: string }) => x.id);
    expect(await seen()).not.toContain(p.id);
    await as(self).post(`/penalties/${p.id}/approve`).expect(403);
    await as(hr).post(`/penalties/${p.id}/approve`).expect(200);
    expect(await seen()).toContain(p.id);
    expect(await prisma.notification.count({ where: { userId: self.id, type: 'PENALTY_APPROVED' } })).toBe(1);
    await as(hr).post(`/penalties/${p.id}/reject`).expect(409);
    await as(hr).post(`/penalties/${p.id}/cancel`).expect(200);
    expect(await seen()).not.toContain(p.id);
  });

  it('can be decided by branch managers only when the setting allows', async () => {
    const p = await create();
    await as(admin).put('/settings', { branchManagerCanApprovePenalties: false }).expect(200);
    expect((await as(manager).post(`/penalties/${p.id}/approve`).expect(403)).body.error.code).toBe('PENALTY_APPROVAL_DISABLED');
    await as(admin).put('/settings', { branchManagerCanApprovePenalties: true }).expect(200);
    await as(manager).post(`/penalties/${p.id}/approve`).expect(200);
  });

  it('stay inside the branch, and away from the manager’s own record', async () => {
    const outsider = await createEmployee();
    await as(manager).post('/penalties', body({ employeeId: outsider.id })).expect(404);
    const foreign = await create(hr, { employeeId: outsider.id });
    await as(manager).post(`/penalties/${foreign.id}/approve`).expect(404);
    const boss = await createEmployee({ branchId: branch.id });
    const account = await createUser('BRANCH_MANAGER', { branchId: branch.id, employeeId: boss.id });
    const own = await create(hr, { employeeId: boss.id });
    await as(account).post(`/penalties/${own.id}/approve`).expect(403);
    await as(account).post(`/penalties/${own.id}/cancel`).expect(403);
  });

  it('keep an attachment that only the right people can open', async () => {
    const p = await create();
    const attach = () => as(hr).post(`/penalties/${p.id}/attachment`).attach('file', Buffer.from('%PDF-1.4'), 'proof.pdf');
    await attach().expect(201);
    await as(self).get(`/penalties/${p.id}/attachment`).expect(404); // not approved yet
    await as(hr).post(`/penalties/${p.id}/approve`).expect(200);
    await as(self).get(`/penalties/${p.id}/attachment`).expect(200);
    await attach().expect(409);
    expect(JSON.stringify((await as(hr).get('/penalties')).body)).not.toContain('attachmentStored');
  });
});

describe('advances', () => {
  const advance = (extra: object = {}) => ({ employeeId: employee.id, amount: 1000, installments: 3, startMonth: '2026-11', ...extra });

  it('split to the cent, across the year end', () => {
    const parts = splitInstallments(1000, 3, new Date('2026-11-01'));
    expect(parts.map((p) => p.amount)).toEqual([333.33, 333.33, 333.34]);
    expect(parts.map((p) => p.month.toISOString().slice(0, 7))).toEqual(['2026-11', '2026-12', '2027-01']);
  });

  it('get a schedule on approval, and cannot be cancelled once repayment starts', async () => {
    const a = (await as(hr).post('/advances', advance()).expect(201)).body.data;
    expect(a.schedule).toEqual([]);
    const approved = (await as(hr).post(`/advances/${a.id}/approve`).expect(200)).body.data;
    expect(approved.schedule).toHaveLength(3);
    await prisma.advanceInstallment.update({ where: { id: approved.schedule[0].id }, data: { paidAt: new Date() } });
    expect((await as(hr).post(`/advances/${a.id}/cancel`).expect(409)).body.error.code).toBe('ADVANCE_IN_REPAYMENT');
  });

  it('are open to HR only, with valid input', async () => {
    await as(manager).get('/advances').expect(403);
    await as(self).get('/advances').expect(403);
    await as(admin).get('/advances').expect(403);
    await as(hr).post('/advances', advance({ amount: 0 })).expect(400);
    await as(hr).post('/advances', advance({ startMonth: '2026-13' })).expect(400);
    await as(hr).post('/advances', advance({ amount: 0.1, installments: 60 })).expect(400);
  });
});
