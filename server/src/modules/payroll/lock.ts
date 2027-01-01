import { conflict } from '../../lib/errors.js';
import { type Db, prisma } from '../../lib/prisma.js';

const key = (d: Date) => d.toISOString().slice(0, 7);

export const lockedMonths = async (db: Db = prisma) => new Set((await db.payrollRun.findMany({ where: { status: 'LOCKED' }, select: { month: true } })).map((r) => key(r.month)));
export const isLocked = (locked: Set<string>, date: Date) => locked.has(key(date));

/** Refuses a change that would contradict pay already approved. Pass the two ends of a range. */
export const assertMonthsOpen = async (from: Date, to = from) => {
  const locked = await lockedMonths();
  for (const month of locked) {
    if (month >= key(from) && month <= key(to)) throw conflict('MONTH_LOCKED', `Payroll for ${month} is locked`);
  }
};
