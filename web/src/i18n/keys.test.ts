import { expect, it } from 'vitest';
import { ar, en } from './strings';

const sources = import.meta.glob('../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const has = (tree: unknown, key: string) =>
  typeof key.split('.').reduce<unknown>((n, k) => (n && typeof n === 'object' ? (n as Record<string, unknown>)[k] : undefined), tree) === 'string';

it('every translation key used in the code exists in both languages', () => {
  const missing: string[] = [];
  for (const [file, code] of Object.entries(sources)) {
    if (file.includes('.test.')) continue;
    const keys = [...code.matchAll(/\bt\('([\w.]+)'/g), ...code.matchAll(/label: '([\w]+\.[\w.]+)'/g)].map((m) => m[1]!);
    for (const key of keys) if (!has(ar, key) || !has(en, key)) missing.push(`${file}: ${key}`);
  }
  expect(missing).toEqual([]);
});
