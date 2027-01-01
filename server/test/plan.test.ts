import type { Holiday, Shift } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { addDays } from '../src/lib/dates.js';
import { type AssignmentWithSteps, planDay } from '../src/modules/schedules/plan.js';

const day = (s: string) => new Date(`${s}T00:00:00Z`);
const shift = (id: string) => ({ id, name: id, nameEn: null, startTime: '08:00', endTime: '16:00', graceMinutes: 0, breakMinutes: 0 }) as Shift;
const employee = { id: 'e', branchId: 'b', departmentId: 'd', branch: { workStart: '09:00', workEnd: '17:00', offDays: [5] } };
const assign = (o: Partial<AssignmentWithSteps> & { pattern: [string | null, number][] }): AssignmentWithSteps =>
  ({
    id: 'a', employeeId: null, departmentId: null, startDate: day('2026-01-04'), endDate: null, offDays: [], createdAt: day('2026-01-01'),
    steps: o.pattern.map(([id, days], order) => ({ id: `${order}`, assignmentId: 'a', order, days, shiftId: id, shift: id ? shift(id) : null })), ...o,
  }) as AssignmentWithSteps;
const shiftOn = (date: string, list: AssignmentWithSteps[], holidays: Holiday[] = []) => {
  const p = planDay(employee, day(date), list, holidays);
  return p.type === 'WORK' ? (p.shift.id ?? 'default') : p.type;
};

describe('planDay', () => {
  it('uses the branch hours and days off without an assignment', () => {
    expect(shiftOn('2026-01-04', [])).toBe('default'); // Sunday
    expect(shiftOn('2026-01-09', [])).toBe('OFF'); // Friday
  });

  it('prefers the employee over the department, and the later start over the earlier', () => {
    const dept = assign({ departmentId: 'd', pattern: [['dept', 7]] });
    const old = assign({ employeeId: 'e', pattern: [['old', 7]] });
    const recent = assign({ employeeId: 'e', startDate: day('2026-02-01'), pattern: [['new', 7]] });
    expect(shiftOn('2026-01-05', [dept])).toBe('dept');
    expect(shiftOn('2026-01-05', [dept, recent, old])).toBe('old');
    expect(shiftOn('2026-02-02', [dept, old, recent])).toBe('new');
  });

  it('falls back when an assignment ends, and ignores other people', () => {
    expect(shiftOn('2026-01-11', [assign({ employeeId: 'e', endDate: day('2026-01-10'), pattern: [['x', 7]] })])).toBe('default');
    expect(shiftOn('2026-01-05', [assign({ employeeId: 'someone', pattern: [['x', 7]] })])).toBe('default');
  });

  it('rotates weekly and repeats', () => {
    const a = [assign({ employeeId: 'e', pattern: [['morning', 7], ['night', 7]] })];
    expect(['2026-01-04', '2026-01-10', '2026-01-11', '2026-01-17', '2026-01-18'].map((d) => shiftOn(d, a))).toEqual(['morning', 'morning', 'night', 'night', 'morning']);
  });

  it('supports four days on, four off', () => {
    const a = [assign({ employeeId: 'e', pattern: [['x', 4], [null, 4]] })];
    const days = Array.from({ length: 9 }, (_, i) => shiftOn(addDays(day('2026-01-04'), i).toISOString().slice(0, 10), a));
    expect(days).toEqual(['x', 'x', 'x', 'x', 'OFF', 'OFF', 'OFF', 'OFF', 'x']);
  });

  it('puts holidays first, only for the branches they cover', () => {
    const h = (branchId: string | null) => ({ id: 'h', branchId, name: 'Eid', nameEn: null, startDate: day('2026-01-05'), endDate: day('2026-01-06'), createdAt: day('2026-01-01') });
    expect(shiftOn('2026-01-06', [], [h(null)])).toBe('HOLIDAY');
    expect(shiftOn('2026-01-07', [], [h(null)])).toBe('default');
    expect(shiftOn('2026-01-06', [], [h('another')])).toBe('default');
  });
});
