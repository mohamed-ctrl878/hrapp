import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type DeviceRecord, wallClock, ZkAdapter } from '../src/adapter.js';
import { ApiFailure, createSender, type PunchBatch, type PunchResult } from '../src/api.js';
import { DiskQueue } from '../src/queue.js';
import { Syncer } from '../src/syncer.js';

const device = { id: '5b0b7c1e-0000-4000-8000-000000000001', ip: '10.0.0.1', port: 4370 };
const other = { ...device, id: '5b0b7c1e-0000-4000-8000-000000000002' };
const ok: PunchResult = { inserted: 0, duplicates: 0, unmatched: 0, rejected: 0, syncRequested: false };
const rec = (timestamp: string, deviceUserId = '1'): DeviceRecord => ({ deviceUserId, timestamp });
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

let dir: string, records: DeviceRecord[], sent: PunchBatch[], respond: (b: PunchBatch) => PunchResult;
const readAll = vi.fn(async () => records);
const create = async () => {
  const queue = new DiskQueue<PunchBatch>(dir);
  await queue.init();
  const send = async (b: PunchBatch) => { const r = respond(b); sent.push(b); return r; };
  return { queue, syncer: new Syncer({ adapter: { readAll }, send, queue, dataDir: dir, log, retryDelayMs: 1, now: () => new Date('2026-01-10T00:00:00Z') }) };
};
const punches = () => sent.flatMap((b) => b.punches ?? []).map((p) => p.timestamp);

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'sync-'));
  records = [rec('2026-01-05T09:00:00'), rec('2026-01-05T17:00:00')];
  sent = [];
  respond = () => ok;
  readAll.mockReset().mockImplementation(async () => records);
});

describe('Syncer', () => {
  it('sends each record once, then only new ones, with a heartbeat every time', async () => {
    const { syncer } = await create();
    await syncer.poll(device);
    records = [...records, rec('2026-01-06T09:00:00')];
    await syncer.poll(device);
    expect(punches()).toEqual(['2026-01-05T09:00:00', '2026-01-05T17:00:00', '2026-01-06T09:00:00']);
    expect(sent.filter((b) => !b.punches)).toHaveLength(2);
  });

  it('reports the device clock as it stands when sending', async () => {
    const { syncer } = await create();
    readAll.mockImplementation((async (_d: unknown, onClock: (c: string) => void) => { onClock('2026-01-10T01:00:00'); return records; }) as never);
    await syncer.poll(device);
    expect(sent.at(-1)!.clock).toMatch(/^2026-01-10T01:00:0\d$/);
    expect(sent.find((b) => b.punches)!.clock).toBeUndefined(); // a queued batch may be sent hours later
  });

  it('sends the photos the API asks for, and sets aside one that fails', async () => {
    const queue = new DiskQueue<PunchBatch>(dir);
    await queue.init();
    const readPhotos = vi.fn(async (_d: unknown, users: string[], onPhoto: (u: string, p: Buffer | null) => Promise<void>) => { for (const u of users) await onPhoto(u, u === '9' ? null : Buffer.from(u)); });
    const sendPhoto = vi.fn(async (_d: string, u: string, _p: Buffer | null) => { if (u === '2') throw new ApiFailure('no', true); });
    const send = async (b: PunchBatch) => ({ ...ok, photosWanted: b.punches ? [] : ['1', '2', '9'] });
    const syncer = new Syncer({ adapter: { readAll, readPhotos }, send, sendPhoto, queue, dataDir: dir, log });
    await syncer.poll(device);
    await syncer.poll(device);
    expect(sendPhoto.mock.calls.map(([, u, p]) => [u, p?.toString()])).toEqual([['1', '1'], ['2', '2'], ['1', '1'], ['9', undefined]]);
  });

  it('loses nothing while the API is down, even across a restart', async () => {
    respond = () => { throw new ApiFailure('down', false); };
    await (await create()).syncer.poll(device);
    expect(sent).toEqual([]);
    respond = () => ok;
    records = []; // the device was cleared in the meantime
    const { syncer, queue } = await create();
    await syncer.poll(device);
    expect(punches()).toEqual(['2026-01-05T09:00:00', '2026-01-05T17:00:00']);
    expect(await queue.names()).toEqual([]);
  });

  it('after a restart skips old records but looks back one day', async () => {
    records = [rec('2026-01-01T09:00:00'), ...records];
    await (await create()).syncer.poll(device);
    sent = [];
    await (await create()).syncer.poll(device);
    expect(punches()).toEqual(['2026-01-05T09:00:00', '2026-01-05T17:00:00']);
  });

  it('retries a device, then reports it unreachable and recovers', async () => {
    readAll.mockRejectedValueOnce(new Error('ETIMEDOUT'));
    const { syncer } = await create();
    await syncer.poll(device);
    expect(punches()).toHaveLength(2);
    sent = [];
    readAll.mockRejectedValue(new Error('ETIMEDOUT'));
    await syncer.poll(device);
    expect(sent).toEqual([{ deviceId: device.id, reachable: false, error: 'ETIMEDOUT' }]);
    expect(readAll).toHaveBeenCalledTimes(5);
  });

  it('re-reads everything when asked, then says it is done', async () => {
    records = [rec('2025-01-01T09:00:00'), ...records];
    const { syncer } = await create();
    respond = () => ({ ...ok, syncRequested: true });
    await syncer.poll(device);
    expect(syncer.isFullSyncPending(device.id)).toBe(true);
    respond = () => ok;
    sent = [];
    await syncer.poll(device);
    expect(punches()).toHaveLength(3);
    expect(sent.at(-1)).toEqual({ deviceId: device.id, fullSyncDone: true });
    expect(syncer.isFullSyncPending(device.id)).toBe(false);
  });

  it('is not blinded by a record dated in the future', async () => {
    records = [rec('2099-01-01T00:00:00')];
    await (await create()).syncer.poll(device);
    sent = [];
    records = [...records, rec('2026-01-09T09:00:00')];
    await (await create()).syncer.poll(device);
    expect(punches()).toContain('2026-01-09T09:00:00');
  });

  it('sets aside a batch the API refuses for good, and keeps other devices moving', async () => {
    respond = (b) => { if (b.punches) throw new ApiFailure('bad', true); return ok; };
    const { syncer, queue } = await create();
    await syncer.poll(device);
    expect(await queue.names()).toEqual([]);
    expect(await readdir(join(dir, 'failed'))).toHaveLength(1);

    respond = (b) => { if (b.deviceId === device.id) throw new ApiFailure('unknown device', false); return ok; };
    records = [rec('2026-01-07T09:00:00')];
    await syncer.poll(device);
    sent = [];
    await syncer.poll(other);
    expect(sent.some((b) => b.deviceId === other.id && b.punches)).toBe(true);
    expect(await queue.names()).toHaveLength(1);
  });

  it('splits large reads into batches', async () => {
    records = Array.from({ length: 1201 }, (_, i) => rec('2026-01-05T09:00:00', String(i)));
    await (await create()).syncer.poll(device);
    expect(sent.filter((b) => b.punches).map((b) => b.punches!.length)).toEqual([500, 500, 201]);
  });
});

describe('ZkAdapter', () => {
  const client = (data: unknown[], err?: unknown) => ({ createSocket: vi.fn(async () => {}), getAttendances: vi.fn(async () => ({ data, err }) as never), disconnect: vi.fn(async () => {}) });

  it('returns the device clock unchanged, and always disconnects', async () => {
    const c = client([{ deviceUserId: 7, recordTime: new Date(2026, 0, 5, 9, 1, 2) }, { deviceUserId: '', recordTime: new Date() }]);
    expect(await new ZkAdapter(1000, async () => c).readAll(device)).toEqual([{ deviceUserId: '7', timestamp: '2026-01-05T09:01:02' }]);
    expect(c.disconnect).toHaveBeenCalled();
    expect(wallClock(new Date(2026, 11, 31, 23, 59, 59))).toBe('2026-12-31T23:59:59');
  });

  it('treats a partial read as a failure, with a readable reason', async () => {
    const c = client([{ deviceUserId: 7, recordTime: new Date() }], { err: new Error('TIMEOUT_ON_RECEIVING') });
    await expect(new ZkAdapter(1000, async () => c).readAll(device)).rejects.toThrow('TIMEOUT_ON_RECEIVING');
    expect(c.disconnect).toHaveBeenCalled();
  });

  it('reports a device that is not there, using the real library', async () => {
    await expect(new ZkAdapter(1000).readAll({ ...device, ip: '127.0.0.1', port: 9 })).rejects.toThrow();
  });
});

describe('createSender', () => {
  const sender = (status: number, body = '{"data":{}}') => createSender('http://api', 'hrk_x', vi.fn(async () => new Response(body, { status })) as never);
  it('separates hopeless batches from temporary trouble', async () => {
    await expect(sender(400)({ deviceId: 'x' })).rejects.toMatchObject({ permanent: true });
    for (const status of [401, 404, 409, 429, 500, 503]) await expect(sender(status)({ deviceId: 'x' })).rejects.toMatchObject({ permanent: false });
  });
});
