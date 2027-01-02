import type { Branch, DocumentType, Employee, User } from '@prisma/client';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { as, createBranch, createEmployee, createUser, unique } from './helpers.js';

let hr: User, manager: User, mine: Branch, other: Branch, colleague: Employee, outsider: Employee, self: User;
beforeAll(async () => {
  [mine, other] = await Promise.all([createBranch(), createBranch()]);
  colleague = await createEmployee({ branchId: mine.id });
  outsider = await createEmployee({ branchId: other.id });
  hr = await createUser('HR_MANAGER');
  manager = await createUser('BRANCH_MANAGER', { branchId: mine.id });
  self = await createUser('EMPLOYEE', { employeeId: colleague.id });
});
const payload = (extra: object = {}) => ({ name: 'أحمد علي', nationalId: unique().padEnd(10, '1'), hireDate: '2026-03-01', branchId: mine.id, ...extra });

describe('registration', () => {
  it('generates a code, stores the date as given, and audits', async () => {
    const e = (await as(hr).post('/employees', payload()).expect(201)).body.data;
    expect(e.code).toMatch(/^EMP-\d{4,}$/);
    expect(e.hireDate).toBe('2026-03-01T00:00:00.000Z');
    expect(await prisma.auditLog.count({ where: { entityId: e.id, action: 'CREATE' } })).toBe(1);
  });

  it('rejects a repeated national ID, or a device number already used in the branch', async () => {
    const first = payload({ deviceUserId: '77' });
    await as(hr).post('/employees', first).expect(201);
    await as(hr).post('/employees', payload({ nationalId: first.nationalId })).expect(409);
    await as(hr).post('/employees', payload({ deviceUserId: '77' })).expect(409);
    await as(hr).post('/employees', payload({ deviceUserId: '77', branchId: other.id })).expect(201);
  });

  it('rejects a department from another branch', async () => {
    const d = await prisma.department.create({ data: { branchId: other.id, name: 'Far' } });
    expect((await as(hr).post('/employees', payload({ departmentId: d.id })).expect(400)).body.error.code).toBe('DEPARTMENT_MISMATCH');
  });

  it('rejects management loops', async () => {
    const a = await createEmployee({ branchId: mine.id });
    const b = await createEmployee({ branchId: mine.id, managerId: a.id });
    expect((await as(hr).put(`/employees/${a.id}`, { managerId: b.id }).expect(400)).body.error.code).toBe('MANAGER_LOOP');
    await as(hr).put(`/employees/${a.id}`, { managerId: a.id }).expect(400);
  });
});

describe('scoping', () => {
  it('keeps a branch manager inside their branch', async () => {
    const ids = (await as(manager).get('/employees?pageSize=100').expect(200)).body.data.map((e: Employee) => e.branchId);
    expect(new Set(ids)).toEqual(new Set([mine.id]));
    await as(manager).get(`/employees/${outsider.id}`).expect(404);
    await as(manager).put(`/employees/${outsider.id}`, { name: 'Nope' }).expect(404);
    await as(manager).post('/employees', payload({ branchId: other.id })).expect(403);
    await as(manager).put(`/employees/${colleague.id}`, { branchId: other.id }).expect(403);
    // asking for another branch must not widen the scope
    expect((await as(manager).get(`/employees?branchId=${other.id}`)).body.data).toEqual([]);
  });

  it('lets an employee read only their own record', async () => {
    expect((await as(self).get('/employees')).body.data.map((e: Employee) => e.id)).toEqual([colleague.id]);
    await as(self).get(`/employees/${outsider.id}`).expect(404);
    await as(self).put(`/employees/${colleague.id}`, { name: 'Me' }).expect(403);
  });
});

describe('end of service', () => {
  it('keeps the record, closes the account, and allows a rehire', async () => {
    const e = await createEmployee({ branchId: mine.id, deviceUserId: '5' });
    const account = await createUser('EMPLOYEE', { employeeId: e.id });
    await as(hr).delete(`/employees/${e.id}`, { date: '2020-01-01' }).expect(400);
    await as(hr).delete(`/employees/${e.id}`, { date: '2026-12-31' }).expect(204);
    const after = (await as(hr).get(`/employees/${e.id}`).expect(200)).body.data;
    expect(after).toMatchObject({ status: 'TERMINATED', terminationDate: '2026-12-31T00:00:00.000Z', deviceUserId: null });
    await as(account).get('/auth/me').expect(401);
    await as(hr).delete(`/employees/${e.id}`).expect(409);
    const list = (await as(hr).get('/employees?pageSize=100')).body.data.map((x: Employee) => x.id);
    expect(list).not.toContain(e.id);
    const back = (await as(hr).put(`/employees/${e.id}`, { status: 'ACTIVE' }).expect(200)).body.data;
    expect(back.terminationDate).toBeNull();
  });

  it('cannot be set through a normal update', () => as(hr).put(`/employees/${colleague.id}`, { status: 'TERMINATED' }).expect(400));
});

describe('headcount', () => {
  it('groups current employees and ignores those who left', async () => {
    const branch = await createBranch();
    const position = await prisma.position.create({ data: { name: unique() } });
    await createEmployee({ branchId: branch.id, positionId: position.id });
    await createEmployee({ branchId: branch.id });
    await createEmployee({ branchId: branch.id, status: 'TERMINATED' });
    const boss = await createUser('BRANCH_MANAGER', { branchId: branch.id });
    const { data } = (await as(boss).get('/employees/count').expect(200)).body;
    expect(data.total).toBe(2);
    expect(data.byBranch).toEqual([{ branch: expect.objectContaining({ id: branch.id }), count: 2 }]);
    expect(data.byPosition).toContainEqual({ position: expect.objectContaining({ id: position.id }), count: 1 });
    expect(data.byStatus).toEqual({ ACTIVE: 2, TERMINATED: 1 });
  });
});

describe('search', () => {
  it('finds people however the name is written, and by any of their numbers', async () => {
    const e = await createEmployee({ name: 'أحمد فؤاد حمزة المنشاوى', nameEn: 'Ahmed Hamza', phone: '01012345678', deviceUserId: '90817' });
    const found = async (search: string, user = hr) => (await as(user).get(`/employees?search=${encodeURIComponent(search)}&pageSize=100`).expect(200)).body.data.map((x: { id: string }) => x.id).includes(e.id);
    for (const text of ['احمد', 'حمزه', 'المنشاوي', 'حمزة أحمد', 'أَحمد', 'احمــد', 'hamza', e.code, '٠١٠١٢٣', '90817', ' احمد   المنشاوي ']) expect([text, await found(text)]).toEqual([text, true]);
    for (const text of ['احمد سمير', 'ـ', '%', '_', "'", '\\\\', '9081']) expect([text, await found(text)]).toEqual([text, false]);
    expect(await found('احمد', manager)).toBe(false); // another branch
    await as(hr).get(`/employees?search=${'x'.repeat(101)}`).expect(400);
  });
});

describe('documents', () => {
  let types: DocumentType[];
  beforeAll(async () => {
    types = await Promise.all([true, true, false].map((isRequired, i) => prisma.documentType.create({ data: { name: `Paper ${i}`, isRequired } })));
  });
  const pdf = Buffer.from('%PDF-1.4 test');
  const send = (user: User, id: string, file = pdf, name = 'عقد.pdf', typeId = types[0]!.id) =>
    as(user).post(`/employees/${id}/documents`).field('typeId', typeId).attach('file', file, name);

  it('uploads, lists, downloads, and deletes', async () => {
    const doc = (await send(hr, colleague.id).expect(201)).body.data;
    expect(doc).toMatchObject({ fileName: 'عقد.pdf', mimeType: 'application/pdf', type: { name: 'Paper 0' } });
    expect(doc).not.toHaveProperty('storedName');
    const file = await as(self).get(`/employees/${colleague.id}/documents/${doc.id}`).expect(200);
    expect(file.headers['content-disposition']).toMatch(/^attachment/);
    await as(self).delete(`/employees/${colleague.id}/documents/${doc.id}`).expect(403);
    await as(hr).delete(`/employees/${colleague.id}/documents/${doc.id}`).expect(204);
    expect((await as(hr).get(`/employees/${colleague.id}/documents`)).body.data).toEqual([]);
  });

  it('checks the real content and the size', async () => {
    const fake = await send(hr, colleague.id, Buffer.from('<script>'), 'x.pdf').expect(400);
    expect(fake.body.error.code).toBe('FILE_TYPE');
    await send(hr, colleague.id, Buffer.concat([pdf, Buffer.alloc(6 * 1024 * 1024)])).expect(413);
  });

  it('cannot be reached through another employee or branch', async () => {
    const doc = (await send(hr, outsider.id).expect(201)).body.data;
    await as(hr).get(`/employees/${colleague.id}/documents/${doc.id}`).expect(404);
    await as(manager).get(`/employees/${outsider.id}/documents/${doc.id}`).expect(404);
    await send(manager, outsider.id).expect(404);
  });
});

describe('required papers', () => {
  const file = Buffer.from('%PDF-1.4 test');
  let worker: Employee, a: DocumentType, b: DocumentType, boss: User, branch: Branch;
  const upload = (typeId: string) => as(boss).post(`/employees/${worker.id}/documents`).field('typeId', typeId).attach('file', file, 'x.pdf');
  const papers = async () => (await as(boss).get(`/employees/${worker.id}`).expect(200)).body.data.papers;
  const listed = async (state: string) => (await as(boss).get(`/employees?papers=${state}`).expect(200)).body.data.map((e: Employee) => e.id);
  beforeAll(async () => {
    await prisma.documentType.updateMany({ data: { isRequired: false } });
    [a, b] = (await Promise.all(['A', 'B'].map((n) => as(hr).post('/document-types', { name: `Required ${n}` }).expect(201)))).map((r) => r.body.data) as [DocumentType, DocumentType];
    branch = await createBranch();
    worker = await createEmployee({ branchId: branch.id });
    boss = await createUser('BRANCH_MANAGER', { branchId: branch.id });
  });

  it('follows uploads, exemptions, and deletions', async () => {
    expect((await papers()).missing.sort()).toEqual([a.id, b.id].sort());
    expect(await listed('missing')).toEqual([worker.id]);
    const doc = (await upload(a.id).expect(201)).body.data;
    expect(await papers()).toEqual({ uploaded: [a.id], exempt: [], missing: [b.id] });
    expect(await listed('complete')).toEqual([]);

    const exempt = (value: boolean) => as(boss).put(`/employees/${worker.id}/document-exemptions/${b.id}`, { exempt: value }).expect(204);
    await exempt(true);
    await exempt(true);
    expect(await papers()).toEqual({ uploaded: [a.id], exempt: [b.id], missing: [] });
    expect(await listed('complete')).toEqual([worker.id]);
    expect(await listed('missing')).toEqual([]);
    expect(await prisma.auditLog.count({ where: { entity: 'DocumentExemption', entityId: worker.id } })).toBe(1);
    await exempt(false);
    expect(await listed('missing')).toEqual([worker.id]);

    await upload(b.id).expect(201);
    expect(await listed('complete')).toEqual([worker.id]);
    await as(boss).delete(`/employees/${worker.id}/documents/${doc.id}`).expect(204);
    expect((await papers()).missing).toEqual([a.id]);
  });

  it('lets HR decide what is required', async () => {
    await as(hr).put(`/document-types/${a.id}`, { isRequired: false }).expect(200);
    expect((await papers()).missing).toEqual([]);
    await as(hr).put(`/document-types/${a.id}`, { isRequired: true, isActive: false }).expect(200);
    expect((await papers()).missing).toEqual([]);
    expect((await upload(a.id).expect(400)).body.error.code).toBe('DOCUMENT_TYPE_UNAVAILABLE');
    // One in use cannot disappear with its files.
    await as(hr).delete(`/document-types/${b.id}`).expect(409);
    await as(boss).post('/document-types', { name: 'Mine' }).expect(403);
  });

  it('keeps exemptions inside the branch, and away from employees', async () => {
    await as(boss).put(`/employees/${outsider.id}/document-exemptions/${b.id}`, { exempt: true }).expect(404);
    await as(self).put(`/employees/${colleague.id}/document-exemptions/${b.id}`, { exempt: true }).expect(403);
    await as(self).get('/document-types').expect(200);
  });

  it('treats everyone as complete when nothing is required', async () => {
    await prisma.documentType.updateMany({ data: { isRequired: false } });
    expect(await listed('complete')).toEqual([worker.id]);
    expect(await listed('missing')).toEqual([]);
  });
});

describe('accounts', () => {
  it('links an employee account by code', async () => {
    const admin = await createUser('SYSTEM_ADMIN');
    const body = { email: `${unique()}@test.local`, name: 'Emp', role: 'EMPLOYEE', password: 'long-enough-password' };
    expect((await as(admin).post('/users', body).expect(400)).body.error.code).toBe('EMPLOYEE_REQUIRED');
    await as(admin).post('/users', { ...body, employeeCode: 'nope' }).expect(400);
    const u = (await as(admin).post('/users', { ...body, employeeCode: outsider.code }).expect(201)).body.data;
    expect(u.employeeId).toBe(outsider.id);
    await as(admin).put(`/users/${u.id}`, { name: 'Renamed' }).expect(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).employeeId).toBe(outsider.id);
  });
});
