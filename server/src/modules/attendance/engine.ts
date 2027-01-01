import type { AttendanceStatus } from '@prisma/client';
import { DateTime } from 'luxon';
import { addDays, isoDate } from '../../lib/dates.js';
import type { DayPlan, PlannedShift } from '../schedules/plan.js';

export interface Interval { start: Date; end: Date }

const MIN = 60_000;
/** A second punch this soon after the first is a double tap, not a check-out. */
const DOUBLE_TAP_MINUTES = 5;
/** How far before or after a shift a punch may be when the neighbouring day is off. */
const EDGE_HOURS = 6;

const at = (date: Date, time: string, zone: string) => DateTime.fromISO(`${isoDate(date)}T${time}`, { zone }).toJSDate();
const midnight = (date: Date, zone: string) => at(date, '00:00', zone);

export const shiftInterval = (date: Date, shift: Pick<PlannedShift, 'startTime' | 'endTime'>, zone: string): Interval => ({
  start: at(date, shift.startTime, zone),
  end: at(shift.endTime > shift.startTime ? date : addDays(date, 1), shift.endTime, zone),
});

/** A permission at 02:00 during a 22:00–06:00 shift falls on the following morning. */
export const permissionInterval = (date: Date, p: { fromTime: string; toTime: string }, plan: DayPlan, zone: string): Interval => {
  const overnight = plan.type === 'WORK' && plan.shift.endTime <= plan.shift.startTime;
  const day = overnight && p.fromTime < plan.shift.startTime ? addDays(date, 1) : date;
  return shiftInterval(day, { startTime: p.fromTime, endTime: p.toTime }, zone);
};

/**
 * The instant that separates one day's punches from the next day's. Each pair of days
 * shares one boundary, so every punch belongs to exactly one day, night shifts included.
 */
export const boundary = (date: Date, today: DayPlan, tomorrow: DayPlan, zone: string): Date => {
  const next = addDays(date, 1);
  const end = today.type === 'WORK' ? shiftInterval(date, today.shift, zone).end : null;
  const start = tomorrow.type === 'WORK' ? shiftInterval(next, tomorrow.shift, zone).start : null;
  if (end && start) return new Date((end.getTime() + start.getTime()) / 2);
  const line = midnight(next, zone).getTime();
  if (end) return new Date(Math.max(line, end.getTime() + EDGE_HOURS * 60 * MIN));
  if (start) return new Date(Math.min(line, start.getTime() - EDGE_HOURS * 60 * MIN));
  return new Date(line);
};

const minutesBetween = (a: Date, b: Date) => Math.max(0, Math.floor((b.getTime() - a.getTime()) / MIN));
const overlap = (a: Interval, b: Interval) =>
  minutesBetween(new Date(Math.max(a.start.getTime(), b.start.getTime())), new Date(Math.min(a.end.getTime(), b.end.getTime())));

export interface DayInput {
  date: Date;
  zone: string;
  plan: DayPlan;
  /** Punches between this day's two boundaries, in order. */
  punches: Date[];
  /** An approved leave that covers this date. */
  leave?: { paid: boolean };
  /** Approved short permissions, which excuse late arrival and early departure. */
  permissions?: Interval[];
  overtimeThreshold: number;
  now: Date;
}

export interface DayResult {
  status: AttendanceStatus;
  shiftId: string | null;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
  checkIn: Date | null;
  checkOut: Date | null;
  workedMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  missingCheckOut: boolean;
  unpaidLeave: boolean;
}

/** Applies the attendance rules to one day. Returns null while there is nothing to record yet. */
export const computeDay = (d: DayInput): DayResult | null => {
  if (midnight(d.date, d.zone) > d.now) return null;

  const checkIn = d.punches[0] ?? null;
  const last = d.punches.at(-1) ?? null;
  const checkOut = checkIn && last && minutesBetween(checkIn, last) >= DOUBLE_TAP_MINUTES ? last : null;
  const span = checkIn && checkOut ? minutesBetween(checkIn, checkOut) : 0;
  const overtime = (m: number) => (m >= d.overtimeThreshold ? m : 0);
  const base: DayResult = {
    status: 'PRESENT', shiftId: null, scheduledStart: null, scheduledEnd: null, checkIn, checkOut,
    workedMinutes: span, lateMinutes: 0, earlyLeaveMinutes: 0, overtimeMinutes: 0, missingCheckOut: false, unpaidLeave: false,
  };

  if (d.plan.type !== 'WORK') {
    return { ...base, status: d.plan.type === 'HOLIDAY' ? 'HOLIDAY' : 'DAY_OFF', overtimeMinutes: overtime(span) };
  }

  const { shift } = d.plan;
  const scheduled = shiftInterval(d.date, shift, d.zone);
  const length = minutesBetween(scheduled.start, scheduled.end);
  const day = {
    ...base, shiftId: shift.id, scheduledStart: scheduled.start, scheduledEnd: scheduled.end,
    // Someone who left after an hour did not take the break.
    workedMinutes: span > length / 2 ? span - shift.breakMinutes : span,
  };
  if (d.leave) return { ...day, status: 'LEAVE', unpaidLeave: !d.leave.paid };
  if (!checkIn) {
    const deadline = scheduled.start.getTime() + shift.graceMinutes * MIN;
    return d.now.getTime() > deadline ? { ...day, status: 'ABSENT' } : null;
  }

  const excused = (gap: Interval) => (d.permissions ?? []).reduce((n, p) => n + overlap(gap, p), 0);
  const arrivedLate = minutesBetween(scheduled.start, checkIn) - excused({ start: scheduled.start, end: checkIn });
  const lateMinutes = arrivedLate > shift.graceMinutes ? arrivedLate : 0;

  // Until the shift ends, the latest punch may be a break and not the final check-out.
  const finished = d.now >= scheduled.end;
  const earlyLeaveMinutes =
    finished && checkOut ? Math.max(0, minutesBetween(checkOut, scheduled.end) - excused({ start: checkOut, end: scheduled.end })) : 0;

  return {
    ...day,
    status: lateMinutes ? 'LATE' : earlyLeaveMinutes ? 'EARLY_LEAVE' : 'PRESENT',
    lateMinutes,
    earlyLeaveMinutes,
    overtimeMinutes: checkOut ? overtime(minutesBetween(scheduled.end, checkOut)) : 0,
    missingCheckOut: finished && !checkOut,
  };
};
