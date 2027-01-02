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
export interface PunchResult { inserted: number; duplicates: number; unmatched: number; rejected: number; syncRequested: boolean; /** Users whose photo the system lacks. Absent on older servers. */ photosWanted?: string[] }

export class ApiFailure extends Error {
  /** True when sending the same batch again can never work. */
  constructor(message: string, readonly permanent: boolean) {
    super(message);
  }
}

export type SendBatch = (batch: PunchBatch) => Promise<PunchResult>;
export type SendPhoto = (deviceId: string, deviceUserId: string, photo: Buffer | null) => Promise<void>;

export const createSender = (url: string, key: string, fetcher: typeof fetch = fetch): SendBatch => (batch) => post<PunchResult>(url, key, '/attendance/punch', batch, fetcher);
export const createPhotoSender = (url: string, key: string, fetcher: typeof fetch = fetch): SendPhoto => async (deviceId, deviceUserId, photo) => {
  await post(url, key, '/attendance/photo', { deviceId, deviceUserId, photo: photo && photo.toString('base64') }, fetcher);
};

const post = async <T>(url: string, key: string, path: string, body: object, fetcher: typeof fetch): Promise<T> => {
  let res: Response;
  try {
    res = await fetcher(new URL(`/api/v1${path}`, url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': key },
      body: JSON.stringify(body),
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
  return ((await res.json()) as { data: T }).data;
};
