import type { AddressInfo } from 'node:net';
import type { Branch, User } from '@prisma/client';
import { SMTPServer } from 'smtp-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { config } from '../src/config.js';
import { prisma } from '../src/lib/prisma.js';
import { as, createBranch, createEmployee, createUser } from './helpers.js';

interface Mail { to: string[]; raw: string }
let inbox: Mail[] = [];
let logins = 0;
// A real mail server on this machine, which refuses one address and one password.
const smtp = new SMTPServer({
  authOptional: true, logger: false, hideSTARTTLS: false,
  onAuth: (auth, _s, done) => {
    logins++;
    if (auth.password === 'right') done(null, { user: 'u' });
    else done(Object.assign(new Error('Bad login'), { responseCode: 535 }));
  },
  onRcptTo: ({ address }, _s, done) => done(address.startsWith('refused') ? new Error('No such user') : null),
  onData: (stream, session, done) => {
    const parts: Buffer[] = [];
    stream.on('data', (c: Buffer) => parts.push(c)).on('end', () => { inbox.push({ to: session.envelope.rcptTo.map((r) => r.address), raw: Buffer.concat(parts).toString() }); done(); });
  },
});

let hr: User, manager: User, a: Branch;
beforeAll(async () => {
  await new Promise<void>((ready) => { smtp.listen(0, '127.0.0.1', ready); });
  a = await createBranch({ nameEn: 'Cairo' });
  const b = await createBranch({ nameEn: 'Giza' });
  const [x, y] = await Promise.all([createEmployee({ branchId: a.id }), createEmployee({ branchId: b.id })]);
  await prisma.attendanceDay.createMany({ data: [x, y].map((e) => ({ employeeId: e.id, date: new Date('2026-01-04'), status: 'LATE' as const, lateMinutes: 30 })) });
  hr = await createUser('HR_MANAGER');
  manager = await createUser('BRANCH_MANAGER', { branchId: a.id });
  await prisma.payrollRun.create({ data: { month: new Date('2026-01-01'), status: 'PROCESSED' } });
});
beforeEach(() => {
  inbox = [];
  // The test server's certificate is self-made.
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
  Object.assign(config, { SMTP_HOST: '127.0.0.1', SMTP_PORT: (smtp.server.address() as AddressInfo).port, SMTP_FROM: 'hr@test.local', SMTP_USER: undefined, SMTP_PASSWORD: undefined });
});
afterAll(() => new Promise<void>((done) => { smtp.close(() => done()); }));

const filters = { from: '2026-01-01', to: '2026-01-31' };
const body = (extra: object = {}) => ({ to: ['boss@test.local'], reports: ['attendance'], format: 'xlsx', lang: 'en', filters, ...extra });
const post = (user: User, extra = {}) => as(user).post('/reports/email', body(extra));
const attachments = (m: Mail) => [...m.raw.matchAll(/filename=([^\r\n;]+)[\s\S]*?\r\n\r\n([A-Za-z0-9+/=\r\n]+)/g)].map(([, name, data]) => ({ name, data: Buffer.from(data!, 'base64') }));

describe('emailing reports', () => {
  it('sends the chosen reports with the chosen filters, in one message', async () => {
    const res = await post(hr, { to: ['boss@test.local', 'owner@test.local'], reports: ['attendance', 'lateness', 'payroll'], filters: { ...filters, groupBy: 'employee', month: '2026-01', branchId: a.id }, note: 'For Sunday' }).expect(200);
    expect(res.body.data).toEqual({ sent: 2, reports: 3 });
    expect(inbox).toHaveLength(1);
    expect(inbox[0]!.to).toEqual(['boss@test.local', 'owner@test.local']);
    const files = attachments(inbox[0]!);
    expect(files.map((f) => f.name)).toEqual(['attendance-2026-01-01-2026-01-31.xlsx', 'lateness-2026-01-01-2026-01-31.xlsx', 'payroll-2026-01.xlsx']);
    for (const f of files) expect(f.data.subarray(0, 2).toString()).toBe('PK');
    for (const text of ['For Sunday', 'Attendance summary by employee', 'Branch: Cairo']) expect(inbox[0]!.raw.replace(/=\r\n/g, '')).toContain(text);
    // Several recipients do not learn about each other.
    expect(inbox[0]!.raw).not.toContain('owner@test.local');
  });

  it('sends PDF as well', async () => {
    await post(hr, { format: 'pdf', lang: 'ar' }).expect(200);
    expect(attachments(inbox[0]!)[0]!.data.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('keeps managers to their branch and away from salaries, and employees out', async () => {
    expect((await post(manager, { reports: ['attendance', 'payroll'], filters: { ...filters, month: '2026-01' } })).status).toBe(403);
    const employee = await createUser('EMPLOYEE', { employeeId: (await createEmployee()).id });
    await post(employee).expect(403);
    await post(await createUser('SYSTEM_ADMIN')).expect(403);
    expect(inbox).toEqual([]);
    const { readSheet } = await import('read-excel-file/node');
    await post(manager).expect(200);
    await post(hr).expect(200);
    const sizes = await Promise.all(inbox.map(async (m) => (await readSheet(attachments(m)[0]!.data)).length));
    expect(sizes[1]! - sizes[0]!).toBe(1);
  });

  it('checks everything before sending', async () => {
    await post(hr, { to: [] }).expect(400);
    await post(hr, { to: ['not an address'] }).expect(400);
    await post(hr, { to: ['a@b.co\r\nBcc: x@y.co'] }).expect(400);
    await post(hr, { to: Array.from({ length: 11 }, (_, i) => `a${i}@test.local`) }).expect(400);
    await post(hr, { reports: [] }).expect(400);
    await post(hr, { reports: ['attendance', 'payroll'] }).expect(400); // no month
    expect(inbox).toEqual([]);
  });

  it('records who sent what to whom', async () => {
    await post(hr, { to: ['audit@test.local'] }).expect(200);
    const row = await prisma.auditLog.findFirstOrThrow({ where: { action: 'EMAIL' }, orderBy: { createdAt: 'desc' } });
    expect(row).toMatchObject({ userId: hr.id, entity: 'Report', after: { to: ['audit@test.local'], reports: ['attendance'] } });
  });

  it('explains what went wrong', async () => {
    const partly = (await post(hr, { to: ['boss@test.local', 'refused@test.local'] }).expect(502)).body.error;
    expect(partly).toMatchObject({ code: 'MAIL_REJECTED', details: ['refused@test.local'] });
    config.SMTP_USER = 'u';
    config.SMTP_PASSWORD = 'wrong';
    expect((await post(hr).expect(502)).body.error.code).toBe('MAIL_AUTH');
    config.SMTP_PASSWORD = 'right';
    await post(hr).expect(200);
    // With certificates checked, as in real use, the password is not offered to this server at all.
    delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
    logins = 0;
    expect((await post(hr).expect(502)).body.error.code).toBe('MAIL_FAILED');
    expect(logins).toBe(0);
    config.SMTP_HOST = '';
    expect((await post(hr).expect(409)).body.error.code).toBe('MAIL_NOT_CONFIGURED');
    expect(await prisma.auditLog.count({ where: { action: 'EMAIL_FAILED' } })).toBe(3);
  });
});
