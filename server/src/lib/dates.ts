import { badRequest } from './errors.js';

const DAY_MS = 86_400_000;

/** Calendar dates are `Date`s at UTC midnight throughout, matching PostgreSQL DATE columns. */
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY_MS);
export const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY_MS);
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
export const weekday = (d: Date) => d.getUTCDay();
export const eachDay = (from: Date, to: Date): Date[] => Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => addDays(from, i));

/** Today's calendar date in a time zone. */
export const todayIn = (timezone: string, now = new Date()) =>
  new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(now)}T00:00:00.000Z`);

export const assertRange = (from: Date, to: Date, maxDays = 366) => {
  if (to < from) throw badRequest('INVALID_RANGE', 'The end date is before the start date');
  if (daysBetween(from, to) >= maxDays) throw badRequest('RANGE_TOO_LONG', `Choose a range of up to ${maxDays} days`);
};
