import { afterAll, describe, expect, it, vi } from 'vitest';
import { type Cache, cached, memoryCache, redisCache } from '../src/lib/cache.js';
import { unique } from './helpers.js';

const url = process.env.TEST_REDIS_URL;
const stores: [string, Cache][] = [['memory', memoryCache()], ...(url ? [['redis', redisCache(url)] as [string, Cache]] : [])];
const down = redisCache('redis://127.0.0.1:1');
afterAll(async () => { for (const c of [...stores.map((s) => s[1]), down]) await c.close(); });

describe.each(stores)('%s cache', (_name, store) => {
  it('computes once, then expires', async () => {
    const key = unique();
    await vi.waitFor(async () => { await store.set('ready', '1', 5); expect(await store.get('ready')).toBe('1'); }, 5000);
    const compute = vi.fn(async () => ({ n: 1 }));
    expect(await cached(key, 1, compute, store)).toEqual({ n: 1 });
    expect(await cached(key, 1, compute, store)).toEqual({ n: 1 });
    expect(compute).toHaveBeenCalledTimes(1);
    await new Promise((r) => setTimeout(r, 1200));
    await cached(key, 1, compute, store);
    expect(compute).toHaveBeenCalledTimes(2);
  });
});

it('shares one computation between simultaneous callers, and does not keep failures', async () => {
  const store = memoryCache(), key = unique();
  const compute = vi.fn(() => new Promise<number>((r) => setTimeout(() => r(5), 20)));
  expect(await Promise.all([cached(key, 5, compute, store), cached(key, 5, compute, store)])).toEqual([5, 5]);
  expect(compute).toHaveBeenCalledTimes(1);
  const other = unique();
  await expect(cached(other, 5, () => Promise.reject(new Error('x')), store)).rejects.toThrow('x');
  expect(await cached(other, 5, async () => 2, store)).toBe(2);
});

it('keeps working when Redis is down', async () => {
  const started = Date.now();
  expect(await cached(unique(), 5, async () => 7, down)).toBe(7);
  expect(Date.now() - started).toBeLessThan(1000);
});
