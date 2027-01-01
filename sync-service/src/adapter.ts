import type { DeviceConfig } from './config.js';

export interface DeviceRecord {
  deviceUserId: string;
  /** The device's own clock, YYYY-MM-DDTHH:mm:ss, with no zone. */
  timestamp: string;
}

/** One method, so a model that speaks another protocol needs only a new adapter. */
export interface DeviceAdapter {
  readAll(device: DeviceConfig): Promise<DeviceRecord[]>;
}

const pad = (n: number) => String(n).padStart(2, '0');
/** node-zklib builds Dates from local parts, so reading local parts returns the device's clock. */
export const wallClock = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

interface ZkClient {
  createSocket(): Promise<void>;
  getAttendances(): Promise<{ data: { deviceUserId: string | number; recordTime: Date }[]; err?: unknown }>;
  disconnect(): Promise<void>;
}
export type ZkFactory = (ip: string, port: number, timeout: number) => Promise<ZkClient>;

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

  async readAll(device: DeviceConfig): Promise<DeviceRecord[]> {
    const client = await this.create(device.ip, device.port, this.timeout);
    try {
      await client.createSocket();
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
