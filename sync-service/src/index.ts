import { pino } from 'pino';
import { ZkAdapter } from './adapter.js';
import { createSender, type PunchBatch } from './api.js';
import { loadConfig } from './config.js';
import { DiskQueue } from './queue.js';
import { Syncer } from './syncer.js';

// Device times are plain wall-clock values. UTC has no daylight-saving gaps that could alter them.
process.env.TZ = 'UTC';

const log = pino();
const config = loadConfig();
const queue = new DiskQueue<PunchBatch>(config.DATA_DIR);
await queue.init();
const syncer = new Syncer({ adapter: new ZkAdapter(config.DEVICE_TIMEOUT_MS), send: createSender(config.API_URL, config.API_KEY), queue, dataDir: config.DATA_DIR, log });

let stopping = false;
const stop = new AbortController();
const wait = (ms: number) =>
  new Promise<void>((done) => {
    const timer = setTimeout(done, ms);
    stop.signal.addEventListener('abort', () => { clearTimeout(timer); done(); }, { once: true });
  });

/** Devices run side by side, so a slow or dead one does not delay the rest. */
const loops = config.devices.map(async (device) => {
  while (!stopping) {
    await syncer.poll(device).catch((err: unknown) => log.error({ err, device: device.id }, 'Poll failed'));
    await wait(syncer.isFullSyncPending(device.id) ? 1000 : config.POLL_SECONDS * 1000);
  }
});
log.info({ devices: config.devices.length, every: config.POLL_SECONDS }, 'Sync service started');

const shutdown = () => {
  stopping = true;
  stop.abort();
  void Promise.all(loops).then(() => process.exit(0));
  setTimeout(() => process.exit(0), 15_000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
