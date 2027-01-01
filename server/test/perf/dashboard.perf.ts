import { expect, it } from 'vitest';
import { config } from '../../src/config.js';
import { todayIn } from '../../src/lib/dates.js';
import { prisma } from '../../src/lib/prisma.js';
import { dashboard } from '../../src/modules/dashboard/service.js';
import { createBranch } from '../helpers.js';

/** Runs apart from the other tests, which would otherwise slow it down and distort the result. */
it('calculates the dashboard in under 300 ms with 3,000 employees', async () => {
  const today = todayIn(config.DEFAULT_TIMEZONE);
  const big = await createBranch();
  const started = performance.now();
  await prisma.$executeRaw`
    INSERT INTO "Employee" ("id", "code", "name", "nationalId", "hireDate", "branchId", "updatedAt")
    SELECT gen_random_uuid(), 'L' || i, 'L' || i, lpad(i::text, 14, '0'), '2024-01-01', ${big.id}::uuid, now() FROM generate_series(1, 3000) i`;
  await prisma.$executeRaw`
    INSERT INTO "AttendanceDay" ("id", "employeeId", "date", "status")
    SELECT gen_random_uuid(), e."id", ${today}::date - d, 'PRESENT' FROM "Employee" e, generate_series(0, 13) d WHERE e."branchId" = ${big.id}::uuid`;
  // What autovacuum does in production shortly after a large change.
  await prisma.$executeRaw`ANALYZE`;
  const inserted = performance.now() - started;
  await dashboard(big.id);
  const times: number[] = [];
  for (let i = 0; i < 7; i++) {
    const t = performance.now();
    expect((await dashboard(big.id)).totals.present).toBe(3000);
    times.push(Math.round(performance.now() - t));
  }
  times.sort((a, b) => a - b);
  console.log(`Insert ${Math.round(inserted)} ms; dashboard median ${times[3]} ms, slowest ${times[6]} ms`);
  expect(times[3]).toBeLessThan(300);
});
