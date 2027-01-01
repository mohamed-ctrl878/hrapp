import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { User } from '@prisma/client';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { attachRealtime, closeRealtime } from '../src/lib/realtime.js';
import { signAccessToken } from '../src/lib/tokens.js';
import { markSilentDevicesOffline, receivePunches } from '../src/modules/devices/service.js';
import { approversFor, notify } from '../src/modules/notifications/service.js';
import { app, as, createBranch, createUser } from './helpers.js';

let server: Server, url: string, hr: User, admin: User, employee: User;
const sockets: Socket[] = [];
const connect = (token: string) =>
  new Promise<Socket>((done, fail) => {
    const s = io(url, { auth: { token }, transports: ['websocket'], reconnection: false });
    sockets.push(s);
    s.on('connect', () => done(s));
    s.on('connect_error', fail);
  });

beforeAll(async () => {
  [hr, admin, employee] = await Promise.all([createUser('HR_MANAGER'), createUser('SYSTEM_ADMIN'), createUser('EMPLOYEE')]);
  server = createServer(app);
  attachRealtime(server);
  await new Promise<void>((r) => server.listen(0, r));
  url = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  sockets.forEach((s) => s.disconnect());
  closeRealtime();
});

describe('live delivery', () => {
  it('reaches the addressee only', async () => {
    const [mine, theirs] = await Promise.all([connect(signAccessToken(hr.id)), connect(signAccessToken(employee.id))]);
    let leaked = false;
    theirs.on('notification', () => (leaked = true));
    const received = new Promise<{ type: string; data: object }>((r) => mine.once('notification', r));
    await notify([hr.id, hr.id], 'DEVICE_OFFLINE', { device: 'Gate' });
    expect(await received).toMatchObject({ type: 'DEVICE_OFFLINE', data: { device: 'Gate' } });
    expect(await prisma.notification.count({ where: { userId: hr.id } })).toBe(1); // repeated recipient, one message
    await new Promise((r) => setTimeout(r, 100));
    expect(leaked).toBe(false);
  });

  it('refuses a bad token, and disconnects a deactivated user', async () => {
    await expect(connect('nonsense')).rejects.toThrow('UNAUTHORIZED');
    const user = await createUser('HR_MANAGER');
    const socket = await connect(signAccessToken(user.id));
    const closed = new Promise((r) => socket.once('disconnect', r));
    await as(admin).put(`/users/${user.id}`, { isActive: false }).expect(200);
    await closed;
  });
});

describe('inbox', () => {
  it('counts unread, marks read, and is private', async () => {
    await notify([employee.id], 'DEVICE_ONLINE', { device: 'A' });
    await notify([employee.id], 'DEVICE_ONLINE', { device: 'B' });
    const inbox = (await as(employee).get('/notifications').expect(200)).body;
    expect(inbox.meta.unread).toBe(2);
    expect(inbox.data.map((n: { data: { device: string } }) => n.data.device)).toEqual(['B', 'A']);
    await as(hr).post(`/notifications/${inbox.data[0].id}/read`).expect(404);
    await as(employee).post(`/notifications/${inbox.data[0].id}/read`).expect(204);
    expect((await as(employee).get('/notifications')).body.meta.unread).toBe(1);
    await as(employee).post('/notifications/read-all').expect(204);
    expect((await as(employee).get('/notifications')).body.meta.unread).toBe(0);
  });
});

describe('recipients', () => {
  it('are HR and the managers of that branch, if active', async () => {
    const [a, b] = await Promise.all([createBranch(), createBranch()]);
    const boss = await createUser('BRANCH_MANAGER', { branchId: a.id });
    const otherBoss = await createUser('BRANCH_MANAGER', { branchId: b.id });
    const list = await approversFor(a.id);
    expect(list).toEqual(expect.arrayContaining([hr.id, boss.id]));
    expect(list).not.toContain(otherBoss.id);
    expect(list).not.toContain(admin.id);
  });
});

describe('device alerts', () => {
  it('are sent when the status changes, not on every report', async () => {
    const branch = await createBranch();
    const d = await prisma.device.create({ data: { branchId: branch.id, name: 'Alert gate', ip: '10.9.9.9' } });
    const report = (reachable: boolean) => receivePunches({ deviceId: d.id, reachable, fullSyncDone: false, punches: [] });
    const types = async () =>
      (await prisma.notification.findMany({ where: { userId: admin.id, data: { path: ['deviceId'], equals: d.id } }, orderBy: { createdAt: 'asc' } })).map((n) => n.type);
    await report(true);
    expect(await types()).toEqual([]);
    await report(false);
    await report(false);
    await report(true);
    await markSilentDevicesOffline(new Date(Date.now() + 10 * 60_000));
    await markSilentDevicesOffline(new Date(Date.now() + 11 * 60_000));
    expect(await types()).toEqual(['DEVICE_OFFLINE', 'DEVICE_ONLINE', 'DEVICE_OFFLINE']);
  });
});
