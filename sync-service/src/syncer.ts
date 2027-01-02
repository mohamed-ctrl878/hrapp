import { join } from 'node:path';
import type { DeviceAdapter, DeviceRecord } from './adapter.js';
import { ApiFailure, type PunchBatch, type SendBatch, type SendPhoto } from './api.js';
import type { DeviceConfig } from './config.js';
import { type DiskQueue, readJson, writeAtomic } from './queue.js';

interface Logger { info(o: object, m: string): void; warn(o: object, m: string): void; error(o: object, m: string): void }
interface Options {
  adapter: DeviceAdapter;
  send: SendBatch;
  sendPhoto?: SendPhoto;
  queue: DiskQueue<PunchBatch>;
  dataDir: string;
  log: Logger;
  attempts?: number;
  retryDelayMs?: number;
  now?: () => Date;
}

const BATCH = 500;
const PHOTO_PAUSE_MS = 3600_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const keyOf = (r: DeviceRecord) => `${r.deviceUserId}@${r.timestamp}`;
/** Shifts a wall-clock string by whole days. */
const shiftDays = (t: string, days: number) => new Date(Date.parse(`${t}Z`) + days * 86_400_000).toISOString().slice(0, 19);

export class Syncer {
  private readonly queued = new Map<string, Set<string>>();
  private readonly fullRequested = new Set<string>();
  /** Users whose photo failed, and until when to leave them. One bad photo must not hold up the rest. */
  private readonly photoPause = new Map<string, number>();
  private flushing: Promise<void> | null = null;

  constructor(private readonly o: Options) {}

  private statePath = (id: string) => join(this.o.dataDir, `state-${id}.json`);

  private async readDevice(device: DeviceConfig, onClock: (clock: string) => void): Promise<DeviceRecord[]> {
    const attempts = this.o.attempts ?? 3;
    for (let i = 1; ; i++) {
      try {
        return await this.o.adapter.readAll(device, onClock);
      } catch (e) {
        if (i >= attempts) throw e;
        await sleep((this.o.retryDelayMs ?? 2000) * 2 ** (i - 1));
      }
    }
  }

  /** Reads one device, puts anything new on the disk queue, then sends what is waiting. */
  async poll(device: DeviceConfig): Promise<void> {
    const full = this.fullRequested.has(device.id);
    let records: DeviceRecord[];
    let clock: { shown: string; at: number } | undefined;
    try {
      records = await this.readDevice(device, (shown) => (clock = { shown, at: Date.now() }));
    } catch (e) {
      const error = (e as Error).message;
      this.o.log.warn({ device: device.id, error }, 'Device unreachable');
      await this.report({ deviceId: device.id, reachable: false, error });
      await this.flush();
      return;
    }

    const { last } = await readJson<{ last: string | null }>(this.statePath(device.id), { last: null });
    const seen = this.queued.get(device.id) ?? new Set<string>();
    this.queued.set(device.id, seen);
    // Looks back a day in case the device clock was corrected. The API drops repeats.
    const since = last && !full ? shiftDays(last, -1) : '';
    const fresh = records.filter((r) => r.timestamp >= since && (full || !seen.has(keyOf(r))));

    for (let i = 0; i < fresh.length; i += BATCH) await this.o.queue.push({ deviceId: device.id, punches: fresh.slice(i, i + BATCH) });
    // Saved only after the batches are on disk, so a crash in between repeats records and never skips them.
    fresh.forEach((r) => seen.add(keyOf(r)));
    // A record dated in the future would hide every real one after it.
    const horizon = shiftDays((this.o.now?.() ?? new Date()).toISOString().slice(0, 19), 1);
    const newest = records.reduce((max, r) => (r.timestamp > max && r.timestamp <= horizon ? r.timestamp : max), last ?? '');
    if (newest && newest !== last) await writeAtomic(this.statePath(device.id), { last: newest });
    for (const k of seen) if (newest && k.slice(k.lastIndexOf('@') + 1) < shiftDays(newest, -2)) seen.delete(k);

    const sent = await this.flush();
    if (fresh.length) this.o.log.info({ device: device.id, records: fresh.length }, 'Queued new records');
    if (sent && full) this.fullRequested.delete(device.id);
    // Sending a long backlog takes time, which is not the clock's fault.
    const now = clock && new Date(Date.parse(`${clock.shown}Z`) + Date.now() - clock.at).toISOString().slice(0, 19);
    const wanted = await this.report({ deviceId: device.id, ...(now && { clock: now }), ...(sent && full && { fullSyncDone: true }) });
    if (wanted.length) await this.sendPhotos(device, wanted);
  }

  /** Photos are a convenience: a failure is logged, and the API asks again next time. */
  private async sendPhotos(device: DeviceConfig, users: string[]) {
    const { adapter, sendPhoto, log } = this.o;
    const left = users.filter((u) => (this.photoPause.get(`${device.id}:${u}`) ?? 0) <= Date.now());
    if (!adapter.readPhotos || !sendPhoto || !left.length) return;
    try {
      let found = 0;
      await adapter.readPhotos(device, [...left], async (user, photo) => {
        await sendPhoto(device.id, user, photo);
        left.shift();
        if (photo) found += 1;
      });
      if (found) log.info({ device: device.id, photos: found }, 'Sent user photos');
    } catch (e) {
      this.photoPause.set(`${device.id}:${left[0]}`, Date.now() + PHOTO_PAUSE_MS);
      log.warn({ device: device.id, user: left[0], error: (e as Error).message }, 'Could not copy a user photo; will try it again in an hour');
    }
  }

  /** Heartbeats are not queued: an old one says nothing. */
  private async report(batch: PunchBatch): Promise<string[]> {
    try {
      const result = await this.o.send(batch);
      if (result.syncRequested) this.fullRequested.add(batch.deviceId);
      return result.photosWanted ?? [];
    } catch (e) {
      this.o.log.warn({ error: (e as Error).message }, 'Could not report status');
      return [];
    }
  }

  isFullSyncPending = (id: string) => this.fullRequested.has(id);

  /** Sends waiting batches in order. Returns true when the queue is empty. */
  async flush(): Promise<boolean> {
    this.flushing ??= this.drain().finally(() => (this.flushing = null));
    await this.flushing;
    return (await this.o.queue.names()).length === 0;
  }

  private async drain() {
    // A device the API refuses must not hold up the others, but its own batches stay in order.
    const blocked = new Set<string>();
    for (const name of await this.o.queue.names()) {
      const batch = await this.o.queue.read(name);
      if (blocked.has(batch.deviceId)) continue;
      try {
        const result = await this.o.send(batch);
        await this.o.queue.remove(name);
        if (result.rejected) this.o.log.warn({ device: batch.deviceId, rejected: result.rejected }, 'Records dated in the future were set aside: check the device clock');
        if (result.syncRequested) this.fullRequested.add(batch.deviceId);
      } catch (e) {
        if (!(e instanceof ApiFailure)) throw e;
        if (e.permanent) {
          this.o.log.error({ name, error: e.message }, 'Batch refused; moved to the failed folder');
          await this.o.queue.quarantine(name);
        } else {
          this.o.log.warn({ error: e.message }, 'Will send again later');
          blocked.add(batch.deviceId);
        }
      }
    }
  }
}
