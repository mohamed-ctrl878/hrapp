import type { Branch, Device, User } from '@prisma/client';
import { DateTime } from 'luxon';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { markSilentDevicesOffline } from '../src/modules/devices/service.js';
import { app, as, createBranch, createEmployee, createUser } from './helpers.js';

let admin: User, hr: User, branch: Branch, device: Device, key: string;
let host = 1;
const newDevice = (branchId: string) => prisma.device.create({ data: { branchId, name: 'Gate', ip: `10.0.0.${host++}` } });
const send = (body: object, k = key) => request(app).post('/api/v1/attendance/punch').set('X-API-Key', k).send({ deviceId: device.id, ...body });
const punch = (deviceUserId: string, timestamp: string) => ({ deviceUserId, timestamp });

beforeAll(async () => {
  admin = await createUser('SYSTEM_ADMIN');
  hr = await createUser('HR_MANAGER');
  branch = await createBranch({ timezone: 'Africa/Cairo' });
  device = await newDevice(branch.id);
  key = (await as(admin).post('/api-keys', { name: 'Sync service' }).expect(201)).body.data.key;
});

describe('API keys', () => {
  it('open the punch endpoint and nothing else', async () => {
    await send({}).expect(200);
    for (const path of ['/employees', '/devices', '/attendance', '/users']) {
      await request(app).get(`/api/v1${path}`).set('X-API-Key', key).expect(401);
      await request(app).get(`/api/v1${path}`).set('Authorization', `Bearer ${key}`).expect(401);
    }
  });

  it('are stored hashed, shown once, and stop working when revoked', async () => {
    const created = (await as(admin).post('/api-keys', { name: 'Temporary' })).body.data;
    expect(JSON.stringify(await prisma.apiKey.findMany())).not.toContain(created.key);
    expect(JSON.stringify((await as(admin).get('/api-keys')).body)).not.toMatch(/keyHash|"key"/);
    await send({}, created.key).expect(200);
    await as(admin).delete(`/api-keys/${created.id}`).expect(204);
    await send({}, created.key).expect(401);
    await send({}, 'wrong').expect(401);
    await as(hr).post('/api-keys', { name: 'Mine' }).expect(403);
  });
});

describe('receiving punches', () => {
  it('reads device time in the branch zone, ignores repeats, and updates attendance', async () => {
    const e = await createEmployee({ branchId: branch.id, deviceUserId: '11' });
    const punches = [punch('11', '2026-01-05T09:30:00'), punch('11', '2026-01-05T17:00:00')];
    expect((await send({ punches }).expect(200)).body.data).toMatchObject({ received: 2, inserted: 2, duplicates: 0, unmatched: 0 });
    expect((await send({ punches: [...punches, punch('11', '2026-01-05T17:01:00')] })).body.data).toMatchObject({ inserted: 1, duplicates: 2 });
    const day = await prisma.attendanceDay.findFirstOrThrow({ where: { employeeId: e.id, date: new Date('2026-01-05') } });
    expect(day).toMatchObject({ status: 'LATE', lateMinutes: 30, checkIn: new Date('2026-01-05T07:30:00Z') });
  });

  it('uses daylight saving time in summer', async () => {
    const e = await createEmployee({ branchId: branch.id, deviceUserId: '12' });
    await send({ punches: [punch('12', '2026-07-06T09:00:00')] }).expect(200);
    expect((await prisma.attendancePunch.findFirstOrThrow({ where: { employeeId: e.id } })).timestamp).toEqual(new Date('2026-07-06T06:00:00Z'));
  });

  it('keeps punches of unknown numbers, and hands them over once the number is linked', async () => {
    await send({ punches: [punch('99', '2026-01-06T09:00:00'), punch('99', '2026-01-06T17:00:00')] }).expect(200);
    const list = (await as(hr).get('/devices/unmatched').expect(200)).body.data;
    expect(list).toContainEqual(expect.objectContaining({ deviceUserId: '99', count: 2 }));
    const e = await createEmployee({ branchId: branch.id });
    await as(hr).put(`/employees/${e.id}`, { deviceUserId: '99' }).expect(200);
    const day = await prisma.attendanceDay.findFirstOrThrow({ where: { employeeId: e.id, date: new Date('2026-01-06') } });
    expect(day).toMatchObject({ status: 'PRESENT', workedMinutes: 480 });
  });

  it('does not give a new hire the punches of the number’s previous holder', async () => {
    await send({ punches: [punch('55', '2025-06-01T09:00:00')] });
    const e = await createEmployee({ branchId: branch.id, hireDate: new Date('2026-01-01') });
    await as(hr).put(`/employees/${e.id}`, { deviceUserId: '55' }).expect(200);
    await send({ punches: [punch('55', '2025-06-02T09:00:00')] });
    expect(await prisma.attendancePunch.count({ where: { employeeId: e.id } })).toBe(0);
  });

  it('separates equal numbers in different branches', async () => {
    const far = await createBranch();
    const here = await createEmployee({ branchId: branch.id, deviceUserId: '7' });
    const there = await createEmployee({ branchId: far.id, deviceUserId: '7' });
    const farDevice = await newDevice(far.id);
    await send({ deviceId: farDevice.id, punches: [punch('7', '2026-01-05T09:00:00')] }).expect(200);
    expect(await prisma.attendancePunch.count({ where: { employeeId: there.id } })).toBe(1);
    expect(await prisma.attendancePunch.count({ where: { employeeId: here.id } })).toBe(0);
  });

  it('rejects future times from a wrong clock without losing the rest', async () => {
    const res = await send({ punches: [punch('7', '2099-01-01T09:00:00'), punch('7', '2026-01-08T09:00:00')] }).expect(200);
    expect(res.body.data).toMatchObject({ inserted: 1, rejected: 1 });
    // it stays on record without counting, even if the device is read again
    expect(await prisma.attendancePunch.findFirstOrThrow({ where: { timestamp: { gt: new Date('2098-01-01') } } })).toMatchObject({ excludeReason: 'DEVICE_CLOCK', excludedById: null });
    expect((await send({ punches: [punch('7', '2099-01-01T09:00:00')] })).body.data).toMatchObject({ inserted: 0, duplicates: 1, rejected: 0 });
    await send({ punches: [punch('7', 'yesterday')] }).expect(400);
  });
});

describe('device status', () => {
  const state = () => prisma.device.findUniqueOrThrow({ where: { id: device.id } });

  it('follows reports, and goes offline after silence', async () => {
    await send({});
    expect(await state()).toMatchObject({ isOnline: true, lastError: null });
    await send({ reachable: false, error: 'ETIMEDOUT' });
    expect(await state()).toMatchObject({ isOnline: false, lastError: 'ETIMEDOUT' });
    await send({});
    expect(await markSilentDevicesOffline()).toEqual([]);
    const gone = await markSilentDevicesOffline(new Date(Date.now() + 6 * 60_000));
    expect(gone.map((d) => d.id)).toContain(device.id);
    expect((await state()).isOnline).toBe(false);
  });

  it('warns once when the device clock is wrong, until it is right again', async () => {
    const clock = (minutes: number) => DateTime.now().setZone(branch.timezone).plus({ minutes }).toFormat("yyyy-MM-dd'T'HH:mm:ss");
    const warnings = () => prisma.notification.findMany({ where: { userId: admin.id, type: { startsWith: 'DEVICE_CLOCK' } }, orderBy: { createdAt: 'asc' } });
    await send({ clock: clock(0) }).expect(200);
    const start = (await warnings()).length;
    expect((await state()).clockOffsetMinutes).toBeNull();
    await send({ clock: clock(3) }); // ordinary drift
    expect((await state()).clockOffsetMinutes).toBeNull();
    await send({ clock: clock(60) });
    await send({ clock: clock(60) });
    await send({}); // a report without a clock proves nothing
    expect((await state()).clockOffsetMinutes).toBe(60);
    expect((await as(hr).get('/dashboard/kpis')).body.data.alerts.wrongClocks).toEqual([expect.objectContaining({ id: device.id, clockOffsetMinutes: 60 })]);
    await send({ clock: clock(0) });
    expect((await state()).clockOffsetMinutes).toBeNull();
    await send({ clock: clock(-90) });
    expect((await warnings()).slice(start).map((n) => [n.type, n.data])).toEqual([
      ['DEVICE_CLOCK_AHEAD', expect.objectContaining({ minutes: 60 })], ['DEVICE_CLOCK_BEHIND', expect.objectContaining({ minutes: 90 })],
    ]);
    await as(admin).put('/settings', { deviceClockToleranceMinutes: 60 }).expect(200);
    await send({ clock: clock(-50) });
    expect((await state()).clockOffsetMinutes).toBeNull();
    await as(admin).put('/settings', { deviceClockToleranceMinutes: 5 }).expect(200);
  });

  it('does not count punches made while the clock ran ahead, even after the time has passed', async () => {
    const e = await createEmployee({ branchId: branch.id, deviceUserId: '61' });
    const ahead = DateTime.now().setZone(branch.timezone).plus({ hours: 1 }).toFormat("yyyy-MM-dd'T'HH:mm:ss");
    expect((await send({ punches: [punch('61', ahead)] })).body.data).toMatchObject({ inserted: 0, rejected: 1 });
    expect((await state()).clockOffsetMinutes).toBe(60);
    expect(await prisma.attendancePunch.count({ where: { employeeId: e.id, excludedAt: { not: null } } })).toBe(1);
    expect(await prisma.attendanceDay.count({ where: { employeeId: e.id, checkIn: { not: null } } })).toBe(0);
  });

  it('passes "sync now" to the service until a full read is done', async () => {
    await as(hr).post(`/devices/${device.id}/sync`).expect(403);
    await as(admin).post(`/devices/${device.id}/sync`).expect(202);
    expect((await send({})).body.data.syncRequested).toBe(true);
    expect((await send({ fullSyncDone: true })).body.data.syncRequested).toBe(false);
    expect((await send({})).body.data.syncRequested).toBe(false);
  });
});

describe('managing devices', () => {
  it('is for system admins, while HR can look', async () => {
    const body = { branchId: branch.id, name: 'Back door', ip: '192.168.1.50' };
    await as(hr).post('/devices', body).expect(403);
    const d = (await as(admin).post('/devices', body).expect(201)).body.data;
    expect(d.port).toBe(4370);
    await as(admin).post('/devices', body).expect(409);
    await as(admin).post('/devices', { ...body, ip: 'not-an-ip' }).expect(400);
    await as(hr).get('/devices').expect(200);
    await as(admin).put(`/devices/${d.id}`, { isActive: false }).expect(200);
    await send({ deviceId: d.id }).expect(409);
  });

  it('cannot be deleted or moved once it has records', async () => {
    const other = await createBranch();
    await as(admin).delete(`/devices/${device.id}`).expect(409);
    expect((await as(admin).put(`/devices/${device.id}`, { branchId: other.id }).expect(409)).body.error.code).toBe('DEVICE_HAS_RECORDS');
  });
});
