import type { DeviceRecord } from './adapter.js';

export interface PunchBatch {
  deviceId: string;
  reachable?: boolean;
  error?: string;
  fullSyncDone?: boolean;
  /** The device's own clock at the moment of sending, with no zone. */
  clock?: string;
  punches?: DeviceRecord[];
}
export interface PunchResult { inserted: number; duplicates: number; unmatched: number; rejected: number; syncRequested: boolean }

export class ApiFailure extends Error {
  /** True when sending the same batch again can never work. */
  constructor(message: string, readonly permanent: boolean) {
    super(message);
  }
}

export type SendBatch = (batch: PunchBatch) => Promise<PunchResult>;

export const createSender = (url: string, key: string, fetcher: typeof fetch = fetch): SendBatch => async (batch) => {
  let res: Response;
  try {
    res = await fetcher(new URL('/api/v1/attendance/punch', url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': key },
      body: JSON.stringify(batch),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    throw new ApiFailure(`API unreachable: ${(e as Error).message}`, false);
  }
  if (!res.ok) {
    const text = (await res.text()).slice(0, 300);
    // Only a malformed batch is hopeless. A bad key or an unknown device can be fixed by an admin.
    throw new ApiFailure(`API answered ${res.status}: ${text}`, res.status === 400 || res.status === 413);
  }
  return ((await res.json()) as { data: PunchResult }).data;
};
