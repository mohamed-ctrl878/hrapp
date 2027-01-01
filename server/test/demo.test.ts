import { expect, it } from 'vitest';
import { seedDemo } from '../src/demo.js';
import { prisma } from '../src/lib/prisma.js';
import { as } from './helpers.js';

it('fills an empty system, once, with data every screen can show', async () => {
  const added = await seedDemo('demo-password-1', 10, 35);
  expect(added.employees).toBe(10);
  const hr = await prisma.user.findFirstOrThrow({ where: { role: 'HR_MANAGER' } });
  const { totals, alerts } = (await as(hr).get('/dashboard/kpis').expect(200)).body.data;
  expect(totals.employees).toBe(10);
  expect(alerts.pendingLeaves).toBe(2);
  const runs = (await as(hr).get('/payroll/runs').expect(200)).body.data;
  expect(runs[0]).toMatchObject({ status: 'LOCKED', totals: { employees: 10 } });
  await expect(seedDemo('demo-password-1')).rejects.toThrow('already has employees');
});
