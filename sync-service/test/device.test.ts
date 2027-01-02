import { type ChildProcess, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ZkAdapter } from '../src/adapter.js';
import { defaultKeyAnswer } from '../src/photos.js';
import { FakeDevice } from './fake-device.js';

const cleanups: (() => unknown)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
const device = async (punches: FakeDevice['punches']) => {
  const fake = new FakeDevice(punches);
  const port = await fake.start();
  cleanups.push(() => fake.stop());
  return { fake, port };
};
const at = (i: number) => `2026-01-${String(1 + (i % 28)).padStart(2, '0')}T${String(i % 24).padStart(2, '0')}:30:15`;

// The library waits out its own fixed delays, so these take a few seconds.
describe('reading through the real library', { timeout: 30_000 }, () => {
  it('gets users and wall-clock times', async () => {
    const { port } = await device([{ user: '7', time: '2026-01-31T08:59:59' }, { user: '123456789', time: '2026-12-01T00:00:00' }]);
    expect(await new ZkAdapter(3000).readAll({ id: randomUUID(), ip: '127.0.0.1', port })).toEqual([
      { deviceUserId: '7', timestamp: '2026-01-31T08:59:59' }, { deviceUserId: '123456789', timestamp: '2026-12-01T00:00:00' },
    ]);
  });

  it('reads the device clock, and manages without one', async () => {
    const { fake, port } = await device(Array.from({ length: 50 }, (_, i) => ({ user: '7', time: at(i) })));
    const onClock = vi.fn();
    const read = () => new ZkAdapter(3000).readAll({ id: randomUUID(), ip: '127.0.0.1', port }, onClock);
    expect(await read()).toHaveLength(50);
    expect(onClock).not.toHaveBeenCalled();
    for (const clock of ['2026-12-31T23:59:58', '2028-02-29T00:00:00']) {
      fake.clock = clock;
      expect(await read()).toHaveLength(50);
      expect(onClock).toHaveBeenLastCalledWith(clock);
    }
  });

  it('gets every record of a memory larger than one chunk', async () => {
    const punches = Array.from({ length: 4000 }, (_, i) => ({ user: String(i), time: at(i) }));
    const { port } = await device(punches);
    const records = await new ZkAdapter(3000).readAll({ id: randomUUID(), ip: '127.0.0.1', port });
    expect(records).toEqual(punches.map((p) => ({ deviceUserId: p.user, timestamp: p.time })));
  });

  it('takes a device that was wiped as empty, not as broken', async () => {
    const { fake, port } = await device([]);
    const read = () => new ZkAdapter(1000).readAll({ id: randomUUID(), ip: '127.0.0.1', port });
    expect(await read()).toEqual([]);
    fake.punches.push({ user: '7', time: '2026-01-31T08:59:59' });
    expect(await read()).toHaveLength(1);
    // A model that does not tell is read as before.
    fake.countsRecords = false;
    expect(await read()).toHaveLength(1);
  });

  it('reads user photos that arrive in several messages, and says who has none', async () => {
    const { fake, port } = await device([]);
    const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(9001, 7)]);
    fake.photos.set('1', photo).set('3', Buffer.from([0xff, 0xd8, 0xff]));
    const got: [string, Buffer | null][] = [];
    const read = () => new ZkAdapter(1000).readPhotos({ id: randomUUID(), ip: '127.0.0.1', port }, ['1', '2', '3'], async (user, p) => void got.push([user, p]));
    await read();
    expect(got).toEqual([['1', photo], ['2', null], ['3', fake.photos.get('3')]]);
    // What a device with the default Comm Key accepted for session 0x1234.
    fake.keyAnswer = defaultKeyAnswer(0x1234).toString('hex');
    await read();
    expect(got).toHaveLength(6);
    fake.keyAnswer = '00';
    await expect(read()).rejects.toThrow('Comm Key');
    await fake.stop();
    await expect(read()).rejects.toThrow();
  });

  it('reports a device that refuses the connection', async () => {
    const { fake, port } = await device([]);
    await fake.stop();
    await expect(new ZkAdapter(1000).readAll({ id: randomUUID(), ip: '127.0.0.1', port })).rejects.toThrow();
  });
});

describe('the running service', () => {
  const api = async () => {
    const received: { punches?: { deviceUserId: string }[] }[] = [];
    const server: Server = createServer((req, res) => {
      let body = '';
      req.on('data', (d) => (body += d)).on('end', () => {
        received.push(JSON.parse(body));
        res.setHeader('Content-Type', 'application/json').end(JSON.stringify({ data: { syncRequested: false } }));
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    cleanups.push(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
    return { received, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
  };
  const start = (url: string, port: number): ChildProcess => {
    const dir = mkdtempSync(join(tmpdir(), 'sync-'));
    writeFileSync(join(dir, 'devices.json'), JSON.stringify([{ id: randomUUID(), ip: '127.0.0.1', port }]));
    const child = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
      env: { ...process.env, API_URL: url, API_KEY: 'hrk_test', DEVICES_FILE: join(dir, 'devices.json'), DATA_DIR: join(dir, 'data'), POLL_SECONDS: '5', DEVICE_TIMEOUT_MS: '1000' }, stdio: 'ignore',
    });
    cleanups.push(() => child.kill('SIGKILL'));
    return child;
  };

  it('delivers records, and survives a device that stops answering', async () => {
    const { fake, port } = await device([{ user: '7', time: '2026-01-31T08:59:59' }]);
    const { received, url } = await api();
    const child = start(url, port);
    await vi.waitFor(() => expect(received.flatMap((b) => b.punches ?? [])).toEqual([expect.objectContaining({ deviceUserId: '7' })]), { timeout: 20_000, interval: 200 });
    fake.silent = true;
    await new Promise((r) => setTimeout(r, 9000)); // at least one failed poll
    expect(child.exitCode).toBeNull();
    fake.silent = false;
    fake.punches.push({ user: '8', time: '2026-01-31T09:10:00' });
    await vi.waitFor(() => expect(received.flatMap((b) => b.punches ?? []).map((p) => p.deviceUserId)).toContain('8'), { timeout: 30_000, interval: 200 });
  }, 70_000);
});
