import { describe, expect, it } from 'vitest';
import { boundary, computeDay, type DayInput } from '../src/modules/attendance/engine.js';
import type { DayPlan } from '../src/modules/schedules/plan.js';

// Cairo is UTC+2 in January, so 09:00 local is 07:00Z.
const zone = 'Africa/Cairo';
const date = new Date('2026-01-05T00:00:00Z');
const t = (local: string, day = '2026-01-05') => new Date(`${day}T${local}:00+02:00`);
const work = (startTime = '09:00', endTime = '17:00', graceMinutes = 15, breakMinutes = 60): DayPlan => ({
  type: 'WORK', shift: { id: 's', name: 's', nameEn: null, startTime, endTime, graceMinutes, breakMinutes },
});
const off: DayPlan = { type: 'OFF' };
const run = (o: Partial<DayInput>) => computeDay({ date, zone, plan: work(), punches: [], duplicateMinutes: 5, overtimeThreshold: 30, now: t('23:00'), ...o });

describe('computeDay', () => {
  it('records a normal day and subtracts the break', () =>
    expect(run({ punches: [t('08:55'), t('17:05')] })).toMatchObject({ status: 'PRESENT', workedMinutes: 430, lateMinutes: 0, overtimeMinutes: 0, missingCheckOut: false }));

  it('forgives lateness within the grace period, and counts all of it beyond', () => {
    expect(run({ punches: [t('09:15'), t('17:00')] })).toMatchObject({ status: 'PRESENT', lateMinutes: 0 });
    expect(run({ punches: [t('09:16'), t('17:00')] })).toMatchObject({ status: 'LATE', lateMinutes: 16 });
  });

  it('records early departure and overtime', () => {
    expect(run({ punches: [t('09:00'), t('16:00')] })).toMatchObject({ status: 'EARLY_LEAVE', earlyLeaveMinutes: 60 });
    expect(run({ punches: [t('09:00'), t('17:29')] })).toMatchObject({ overtimeMinutes: 0 });
    expect(run({ punches: [t('09:00'), t('18:30')] })).toMatchObject({ status: 'PRESENT', overtimeMinutes: 90 });
  });

  it('keeps both values when someone is late and leaves early', () =>
    expect(run({ punches: [t('10:00'), t('16:00')] })).toMatchObject({ status: 'LATE', lateMinutes: 60, earlyLeaveMinutes: 60 }));

  it('marks absence only after the grace period has passed', () => {
    expect(run({ now: t('08:00') })).toBeNull();
    expect(run({ now: t('09:15') })).toBeNull();
    expect(run({ now: t('09:16') })).toMatchObject({ status: 'ABSENT' });
    expect(run({ now: t('23:00', '2026-01-04') })).toBeNull();
  });

  it('treats a lone or doubled punch as a missing check-out, but only once the shift is over', () => {
    expect(run({ punches: [t('09:00')] })).toMatchObject({ status: 'PRESENT', checkOut: null, workedMinutes: 0, missingCheckOut: true });
    expect(run({ punches: [t('09:00'), t('09:02')] })).toMatchObject({ checkOut: null, missingCheckOut: true });
    expect(run({ punches: [t('09:00')], now: t('12:00') })).toMatchObject({ missingCheckOut: false });
  });

  it('does not call a midday break an early departure', () =>
    expect(run({ punches: [t('09:00'), t('13:00')], now: t('13:30') })).toMatchObject({ status: 'PRESENT', earlyLeaveMinutes: 0 }));

  it('handles a night shift', () =>
    expect(run({ plan: work('22:00', '06:00'), punches: [t('22:30'), t('06:00', '2026-01-06')], now: t('12:00', '2026-01-06') })).toMatchObject({
      status: 'LATE', lateMinutes: 30, workedMinutes: 390, earlyLeaveMinutes: 0,
    }));

  it('counts work on a day off or holiday as overtime', () => {
    expect(run({ plan: off, punches: [t('10:00'), t('14:00')] })).toMatchObject({ status: 'DAY_OFF', overtimeMinutes: 240 });
    expect(run({ plan: { type: 'HOLIDAY', holiday: { name: 'x', nameEn: null } } })).toMatchObject({ status: 'HOLIDAY', overtimeMinutes: 0 });
  });

  it('applies leave, and permissions only to the minutes they cover', () => {
    expect(run({ leave: { paid: false } })).toMatchObject({ status: 'LEAVE', unpaidLeave: true });
    expect(run({ plan: off, leave: { paid: true } })).toMatchObject({ status: 'DAY_OFF' });
    const permissions = [{ start: t('09:00'), end: t('10:00') }];
    expect(run({ punches: [t('10:10'), t('17:00')], permissions })).toMatchObject({ status: 'PRESENT', lateMinutes: 0 });
    expect(run({ punches: [t('10:30'), t('17:00')], permissions })).toMatchObject({ status: 'LATE', lateMinutes: 30 });
    expect(run({ punches: [t('09:00'), t('15:00')], permissions: [{ start: t('15:00'), end: t('17:00') }] })).toMatchObject({ status: 'PRESENT', earlyLeaveMinutes: 0 });
  });
});

describe('boundary', () => {
  it('splits the gap between two shifts', () => {
    expect(boundary(date, work(), work(), zone)).toEqual(t('01:00', '2026-01-06'));
    expect(boundary(date, work('22:00', '06:00'), work('22:00', '06:00'), zone)).toEqual(t('14:00', '2026-01-06'));
  });
  it('leaves room for a night shift to end on a day off', () => expect(boundary(date, work('22:00', '06:00'), off, zone)).toEqual(t('12:00', '2026-01-06')));
  it('is midnight between days off', () => expect(boundary(date, off, off, zone)).toEqual(t('00:00', '2026-01-06')));
});
