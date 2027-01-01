import { createClient } from 'redis';
import { config } from '../config.js';
import { logger } from './logger.js';

export interface Cache {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, seconds: number): Promise<void>;
  close(): Promise<void>;
}

/** Used when Redis is not configured. Fine for a single server. */
export const memoryCache = (): Cache => {
  const entries = new Map<string, { value: string; expires: number }>();
  return {
    get: async (key) => {
      const hit = entries.get(key);
      if (!hit) return null;
      if (hit.expires > Date.now()) return hit.value;
      entries.delete(key);
      return null;
    },
    set: async (key, value, seconds) => {
      if (entries.size > 500) entries.clear();
      entries.set(key, { value, expires: Date.now() + seconds * 1000 });
    },
    close: async () => entries.clear(),
  };
};

/** A Redis outage only costs speed: every failure counts as a miss. */
export const redisCache = (url: string): Cache => {
  const client = createClient({ url, disableOfflineQueue: true, socket: { connectTimeout: 3000, reconnectStrategy: (n) => Math.min(n * 500, 10_000) } });
  client.on('error', (err: unknown) => logger.warn({ err }, 'Redis error'));
  void client.connect().catch(() => undefined);
  return {
    get: (key) => client.get(`hrms:${key}`).catch(() => null),
    set: async (key, value, seconds) => void (await client.set(`hrms:${key}`, value, { EX: seconds }).catch(() => undefined)),
    close: async () => client.destroy(),
  };
};

export const cache = config.REDIS_URL ? redisCache(config.REDIS_URL) : memoryCache();

/** Returns the cached value, or computes and stores it. Callers asking at the same time share one computation. */
const pending = new Map<string, Promise<unknown>>();
export const cached = async <T>(key: string, seconds: number, compute: () => Promise<T>, store: Cache = cache): Promise<T> => {
  const hit = await store.get(key);
  if (hit) return JSON.parse(hit) as T;
  const running = pending.get(key) as Promise<T> | undefined;
  if (running) return running;
  const work = compute()
    .then(async (value) => {
      await store.set(key, JSON.stringify(value), seconds);
      return value;
    })
    .finally(() => pending.delete(key));
  pending.set(key, work);
  return work;
};
