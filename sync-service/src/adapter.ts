import type { Socket } from 'node:net';
import type { DeviceConfig } from './config.js';
import { readUserPhotos } from './photos.js';

export interface DeviceRecord {
  deviceUserId: string;
  /** The device's own clock, YYYY-MM-DDTHH:mm:ss, with no zone. */
  timestamp: string;
}

/** One method, so a model that speaks another protocol needs only a new adapter. */
export interface DeviceAdapter {
  /** Calls `onClock` with the device's current time, if the device tells it. */
  readAll(device: DeviceConfig, onClock?: (clock: string) => void): Promise<DeviceRecord[]>;
  /** Hands over the stored photo of each user, or null. Absent for models without photos. */
  readPhotos?(device: DeviceConfig, users: string[], onPhoto: (user: string, photo: Buffer | null) => Promise<void>): Promise<void>;
}

const pad = (n: number) => String(n).padStart(2, '0');
/** node-zklib builds Dates from local parts, so reading local parts returns the device's clock. */
export const wallClock = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

const CMD_GET_TIME = 201;
const REPLY_OK = 2000;
/** The device packs its clock into one number, counting every month as 31 days. */
export const decodeClock = (reply: Buffer): string | null => {
  if (reply.length < 12 || reply.readUInt16LE(0) !== REPLY_OK) return null;
  let n = reply.readUInt32LE(8);
  const take = (size: number) => { const part = n % size; n = Math.floor(n / size); return part; };
  const [s, mi, h, d, mo] = [take(60), take(60), take(24), take(31) + 1, take(12) + 1];
  return `${n + 2000}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(s)}`;
};

const CMD_GET_SIZES = 50;
/** True only when the device says plainly that it has room for records and holds none. */
export const isEmptyMemory = (reply: Buffer): boolean =>
  reply.length >= 76 && reply.readUInt16LE(0) === REPLY_OK && reply.readUInt32LE(72) > 0 && reply.readUInt32LE(40) === 0;

interface ZkClient {
  createSocket(): Promise<void>;
  getAttendances(): Promise<{ data: { deviceUserId: string | number; recordTime: Date }[]; err?: unknown }>;
  executeCmd?(command: number, data: string): Promise<Buffer>;
  disconnect(): Promise<void>;
  /** Internal to node-zklib. Absent when it fell back to UDP. */
  zklibTcp?: { socket: Socket | null };
}
export type ZkFactory = (ip: string, port: number, timeout: number) => Promise<ZkClient>;

const MAGIC = Buffer.from([0x50, 0x50, 0x82, 0x7d]);
const HEADER = 8;

/**
 * Hands the library one whole message per `data` event. It drops whatever follows the first message in an event,
 * so when TCP delivered two together, reads of a large memory hung and failed.
 */
export const deliverWholeMessages = (socket: Socket) => {
  const emit = socket.emit.bind(socket) as (event: string, ...args: unknown[]) => boolean;
  let buffer = Buffer.alloc(0);
  let scheduled = false;
  const deliver = () => {
    scheduled = false;
    if (buffer.length < HEADER) return;
    const known = buffer.subarray(0, MAGIC.length).equals(MAGIC);
    const size = known ? HEADER + buffer.readUInt32LE(4) : buffer.length;
    if (buffer.length < size) return;
    const message = buffer.subarray(0, size);
    buffer = buffer.subarray(size);
    emit('data', message);
    // One at a time, because the library attaches its next listener only after handling this one.
    if (buffer.length && !scheduled) {
      scheduled = true;
      setImmediate(deliver);
    }
  };
  socket.emit = ((event: string, ...args: unknown[]) => {
    if (event !== 'data') return emit(event, ...args);
    buffer = Buffer.concat([buffer, args[0] as Buffer]);
    if (!scheduled) deliver();
    return true;
  }) as Socket['emit'];
};

const UDP_PORT = 5200;
const defaultFactory: ZkFactory = async (ip, port, timeout) => {
  const { default: ZKLib } = await import('node-zklib');
  return new ZKLib(ip, port, timeout, UDP_PORT) as ZkClient;
};

/** node-zklib rejects with wrappers that hide the real error in `err`. */
const reason = (e: unknown): string => {
  const inner = (e as { err?: unknown })?.err ?? e;
  return (inner as Error)?.message || (inner as { code?: string })?.code || String(inner);
};

export class ZkAdapter implements DeviceAdapter {
  constructor(private readonly timeout: number, private readonly create: ZkFactory = defaultFactory) {}

  readPhotos(device: DeviceConfig, users: string[], onPhoto: (user: string, photo: Buffer | null) => Promise<void>) {
    return readUserPhotos(device, users, this.timeout, onPhoto);
  }

  async readAll(device: DeviceConfig, onClock?: (clock: string) => void): Promise<DeviceRecord[]> {
    const client = await this.create(device.ip, device.port, this.timeout);
    try {
      await client.createSocket();
      if (client.zklibTcp?.socket) deliverWholeMessages(client.zklibTcp.socket);
      // Not every model answers this, and the records matter more. Asked first, because a device confirms the end
      // of a long transfer with a reply that would be taken for the answer.
      const clock = await client.executeCmd?.(CMD_GET_TIME, '').then(decodeClock).catch(() => null);
      if (clock) onClock?.(clock);
      // With nothing to read, a device answers with an error, which looks the same as a fault.
      if (await client.executeCmd?.(CMD_GET_SIZES, '').then(isEmptyMemory).catch(() => false)) return [];
      const { data, err } = await client.getAttendances();
      // A partial read comes back with both data and an error. Retrying is safer than trusting it.
      if (err) throw err;
      return data
        .map((r) => ({ deviceUserId: String(r.deviceUserId).trim(), recordTime: r.recordTime }))
        .filter((r) => r.deviceUserId && !Number.isNaN(r.recordTime.getTime()))
        .map((r) => ({ deviceUserId: r.deviceUserId, timestamp: wallClock(r.recordTime) }));
    } catch (e) {
      throw new Error(reason(e));
    } finally {
      await client.disconnect().catch(() => undefined);
    }
  }
}
