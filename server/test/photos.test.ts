import { readdir } from 'node:fs/promises';
import type { Branch, Device, User } from '@prisma/client';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { config } from '../src/config.js';
import { prisma } from '../src/lib/prisma.js';
import { app, as, createBranch, createEmployee, createUser } from './helpers.js';

let admin: User, hr: User, branch: Branch, device: Device, second: Device, key: string;
let n = 1;
const jpeg = (text: string) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(text)]);
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const call = (path: string, body: object, k = key) => request(app).post(`/api/v1/attendance/${path}`).set('X-API-Key', k).send(body);
const wanted = async (d = device) => (await call('punch', { deviceId: d.id }).expect(200)).body.data.photosWanted as string[];
const send = async (deviceUserId: string, photo: Buffer | null, d = device) =>
  (await call('photo', { deviceId: d.id, deviceUserId, photo: photo && photo.toString('base64') }).expect(200)).body.data.changed as boolean;
const shown = async (id: string) => (await as(hr).get(`/employees/${id}`).expect(200)).body.data.photo as { version: string; fromDevice: boolean } | null;
const picture = async (id: string, user = hr) => (await as(user).get(`/employees/${id}/photo`).buffer(true).expect(200)).body as Buffer;
const files = async () => (await readdir(config.UPLOAD_DIR)).length;
const age = (hours: number) => prisma.devicePhotoCheck.updateMany({ data: { checkedAt: new Date(Date.now() - hours * 3600_000) } });

beforeAll(async () => {
  admin = await createUser('SYSTEM_ADMIN');
  hr = await createUser('HR_MANAGER');
  key = (await as(admin).post('/api-keys', { name: 'Sync' }).expect(201)).body.data.key;
});
beforeEach(async () => {
  branch = await createBranch();
  [device, second] = await Promise.all([1, 2].map((i) => prisma.device.create({ data: { branchId: branch.id, name: `Gate ${i}`, ip: `10.9.0.${n++}` } }))) as [Device, Device];
});

describe('photos from the device', () => {
  it('asks for each linked employee, and shows the photo that arrives', async () => {
    const e = await createEmployee({ branchId: branch.id, deviceUserId: '1' });
    await createEmployee({ branchId: branch.id });
    await createEmployee({ branchId: branch.id, deviceUserId: '5', status: 'TERMINATED' });
    await createEmployee({ deviceUserId: '6' }); // another branch
    expect(await wanted()).toEqual(['1']);
    expect(await shown(e.id)).toBeNull();
    await as(hr).get(`/employees/${e.id}/photo`).expect(404);

    expect(await send('1', jpeg('one'))).toBe(true);
    expect(await shown(e.id)).toMatchObject({ fromDevice: true });
    expect(await picture(e.id)).toEqual(jpeg('one'));
    expect(await wanted()).toEqual([]);
    const listed = (await as(hr).get(`/employees?branchId=${branch.id}`)).body.data.find((x: { id: string }) => x.id === e.id);
    expect(listed.photo).toEqual(await shown(e.id));
    expect(JSON.stringify(listed)).not.toMatch(/storedName|hash/);
  });

  it('follows a change on the device, and leaves no file behind', async () => {
    const e = await createEmployee({ branchId: branch.id, deviceUserId: '1' });
    await send('1', jpeg('old'));
    const [before, count] = [await shown(e.id), await files()];
    await age(25);
    expect(await wanted()).toEqual(['1']);
    expect(await send('1', jpeg('old'))).toBe(false);
    await age(25);
    expect(await send('1', jpeg('new'))).toBe(true);
    expect((await shown(e.id))!.version).not.toBe(before!.version);
    expect(await files()).toBe(count);
    // One deleted on the device stays on the profile.
    await send('1', null);
    expect(await picture(e.id)).toEqual(jpeg('new'));
  });

  it('looks again sooner for someone without a photo, and asks both devices of a branch', async () => {
    const e = await createEmployee({ branchId: branch.id, deviceUserId: '1' });
    expect(await send('1', null)).toBe(false);
    expect(await wanted()).toEqual([]);
    expect(await wanted(second)).toEqual(['1']);
    await age(0.2);
    expect(await wanted()).toEqual(['1']);
    await send('1', jpeg('second'), second);
    await age(25);
    expect(await wanted()).toEqual([]); // the other device's photo is not fought over
    expect(await send('1', jpeg('first'))).toBe(false);
    expect(await picture(e.id)).toEqual(jpeg('second'));
  });

  it('refuses other files, unknown devices, and bad keys', async () => {
    const e = await createEmployee({ branchId: branch.id, deviceUserId: '1' });
    expect(await send('1', Buffer.from('<script>'))).toBe(false);
    expect(await wanted()).toEqual([]);
    expect(await shown(e.id)).toBeNull();
    expect(await send('404', jpeg('x'))).toBe(false);
    const body = { deviceId: device.id, deviceUserId: '1', photo: jpeg('x').toString('base64') };
    await call('photo', body, 'hrk_wrong').expect(401);
    await call('photo', { ...body, photo: 'not base64!' }).expect(400);
    await call('photo', { ...body, deviceId: e.id }).expect(404);
    await prisma.device.update({ where: { id: device.id }, data: { isActive: false } });
    await call('photo', body).expect(409);
  });

  it('takes a photo as large as the sync service sends', async () => {
    await createEmployee({ branchId: branch.id, deviceUserId: '1' });
    expect(await send('1', jpeg('x'.repeat(480_000)))).toBe(true);
  });

  it('stops when the setting is off', async () => {
    await createEmployee({ branchId: branch.id, deviceUserId: '1' });
    await as(admin).put('/settings', { deviceUserPhotos: false }).expect(200);
    expect(await wanted()).toEqual([]);
    expect(await send('1', jpeg('x'))).toBe(false);
    await as(admin).put('/settings', { deviceUserPhotos: true }).expect(200);
    expect(await wanted()).toEqual(['1']);
  });

  it('drops the photo when the device number changes, as it may show someone else', async () => {
    const e = await createEmployee({ branchId: branch.id, deviceUserId: '1' });
    await send('1', jpeg('wrong person'));
    await as(hr).put(`/employees/${e.id}`, { address: 'Cairo' }).expect(200);
    expect(await shown(e.id)).not.toBeNull();
    const count = await files();
    await as(hr).put(`/employees/${e.id}`, { deviceUserId: '2' }).expect(200);
    expect(await shown(e.id)).toBeNull();
    expect(await files()).toBe(count - 1);
    expect(await wanted()).toEqual(['2']);
  });
});

describe('photos that HR chooses', () => {
  it('stand against the device until HR goes back to it', async () => {
    const e = await createEmployee({ branchId: branch.id, deviceUserId: '1' });
    await send('1', jpeg('device'));
    await as(hr).post(`/employees/${e.id}/photo`).attach('file', png, 'me.png').expect(204);
    expect(await shown(e.id)).toMatchObject({ fromDevice: false });
    await age(25);
    expect(await wanted()).toEqual([]);
    expect(await send('1', jpeg('device'))).toBe(false);
    expect(await picture(e.id)).toEqual(png);

    await as(hr).delete(`/employees/${e.id}/photo`).expect(204);
    expect(await shown(e.id)).toBeNull();
    expect(await wanted()).toEqual([]);

    await as(hr).post(`/employees/${e.id}/photo/from-device`).expect(202);
    expect(await wanted()).toEqual(['1']);
    await send('1', jpeg('device'));
    expect(await shown(e.id)).toMatchObject({ fromDevice: true });
    expect((await prisma.auditLog.findMany({ where: { entityId: e.id }, orderBy: { createdAt: 'asc' } })).map((a) => a.action)).toEqual(['UPLOAD', 'DELETE', 'RESET']);
  });

  it('must be pictures, and need the right to edit', async () => {
    const e = await createEmployee({ branchId: branch.id });
    const other = await createEmployee();
    const count = await files();
    await as(hr).post(`/employees/${e.id}/photo`).attach('file', Buffer.from('%PDF-1.4'), 'x.jpg').expect(400);
    await as(hr).post(`/employees/${e.id}/photo`).attach('file', jpeg('ok'), 'x.jpg').expect(204);
    const manager = await createUser('BRANCH_MANAGER', { branchId: branch.id });
    const self = await createUser('EMPLOYEE', { employeeId: e.id });
    expect(await picture(e.id, manager)).toEqual(jpeg('ok'));
    expect(await picture(e.id, self)).toEqual(jpeg('ok'));
    await as(self).delete(`/employees/${e.id}/photo`).expect(403);
    await as(self).get(`/employees/${other.id}/photo`).expect(404);
    await as(hr).post(`/employees/${other.id}/photo`).attach('file', jpeg('o'), 'x.jpg').expect(204);
    await as(manager).get(`/employees/${other.id}/photo`).expect(404);
    await request(app).get(`/api/v1/employees/${e.id}/photo`).expect(401);
    expect(await files()).toBe(count + 2);
  });
});
