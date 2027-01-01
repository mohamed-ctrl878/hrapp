import { describe, expect, it } from 'vitest';
import { calculatePay, type PayInput } from '../src/modules/payroll/calculate.js';
import { settingsSchema } from '../src/modules/settings/service.js';

const rules = settingsSchema.parse({}); // 30 days, 8 hours, overtime × 1.5
const pay = (o: Partial<PayInput> = {}, r = rules) =>
  calculatePay(
    {
      baseSalary: 9000, daysInMonth: 30, employedDays: 30, components: [], penalties: [], rewards: [], installments: [], ...o,
      attendance: { absentDays: 0, unpaidLeaveDays: 0, lateMinutes: 0, overtimeMinutes: 0, ...o.attendance },
    },
    r,
  );
const amount = (r: ReturnType<typeof pay>, kind: string) => r.lines.filter((l) => l.kind === kind).reduce((n, l) => n + l.amount, 0);

describe('calculatePay', () => {
  it('pays the base and nothing else by default', () => expect(pay()).toEqual({ lines: [{ kind: 'BASE', amount: 9000 }], earnings: 9000, deductions: 0, net: 9000, shortfall: 0 }));

  it('follows net = base + allowances + incentives + overtime − deductions', () => {
    const r = pay({
      components: [
        { type: 'ALLOWANCE', name: 'سكن', nameEn: null, amount: 1000 }, { type: 'INCENTIVE', name: 'حافز', nameEn: null, amount: 500 }, { type: 'DEDUCTION', name: 'تأمينات', nameEn: null, amount: 990 },
      ],
      attendance: { absentDays: 2, unpaidLeaveDays: 1, lateMinutes: 60, overtimeMinutes: 120 }, // a day is 300, an hour 37.50
      penalties: [{ id: 'p1', name: 'x', nameEn: null, method: 'DAYS', value: 0.5 }, { id: 'p2', name: 'y', nameEn: null, method: 'FIXED', value: 75.25 }, { id: 'p3', name: 'z', nameEn: null, method: 'WARNING', value: 0 }],
      installments: [{ id: 'i1', amount: 400 }],
    });
    expect(['OVERTIME', 'ABSENCE', 'UNPAID_LEAVE', 'LATENESS', 'PENALTY', 'DEDUCTION', 'ADVANCE'].map((k) => amount(r, k))).toEqual([112.5, 600, 300, 37.5, 225.25, 990, 400]);
    expect(r).toMatchObject({ earnings: 10612.5, deductions: 2552.75, net: 8059.75 });
    expect(r.lines.some((l) => l.refId === 'p3')).toBe(false);
  });

  it('prorates base and allowances for part of a month, but not incentives', () => {
    const r = pay({ employedDays: 10, components: [{ type: 'ALLOWANCE', name: 'a', nameEn: null, amount: 300 }, { type: 'INCENTIVE', name: 'b', nameEn: null, amount: 300 }] });
    expect([amount(r, 'BASE'), amount(r, 'ALLOWANCE'), amount(r, 'INCENTIVE')]).toEqual([3000, 100, 300]);
  });

  it('pays the largest attendance reward only', () => {
    const r = pay({ rewards: [{ name: 'a', nameEn: null, method: 'FIXED', value: 250 }, { name: 'b', nameEn: null, method: 'DAYS', value: 1 }] });
    expect(r.lines.filter((l) => l.kind === 'INCENTIVE')).toEqual([{ kind: 'INCENTIVE', amount: 300, label: 'b', labelEn: null }]);
  });

  it('never pays below zero, and says how much was left over', () =>
    expect(pay({ baseSalary: 300, penalties: [{ id: 'p', name: 'x', nameEn: null, method: 'FIXED', value: 500 }] })).toMatchObject({ net: 0, shortfall: 200 }));

  it('defers an installment that pay cannot cover', () => {
    const r = pay({ baseSalary: 1000, installments: [{ id: 'big', amount: 1200 }, { id: 'small', amount: 400 }] });
    expect(r.lines.filter((l) => l.kind === 'ADVANCE').map((l) => l.refId)).toEqual(['small']);
    expect(r).toMatchObject({ net: 600, shortfall: 0 });
  });

  it('adds up to the cent with awkward fractions', () => {
    const r = pay({ baseSalary: 7777.77, daysInMonth: 31, employedDays: 17, attendance: { absentDays: 3, unpaidLeaveDays: 0, lateMinutes: 47, overtimeMinutes: 95 } });
    const total = r.lines.reduce((n, l) => n + Math.round(l.amount * 100) * (['BASE', 'OVERTIME'].includes(l.kind) ? 1 : -1), 0);
    expect(total).toBe(Math.round(r.net * 100));
  });

  it('uses the configured rules', () => {
    const r = pay({ attendance: { absentDays: 1, unpaidLeaveDays: 0, lateMinutes: 0, overtimeMinutes: 60 } }, { ...rules, payrollDaysPerMonth: 26, absenceDeductionDays: 2, overtimeRate: 2 });
    expect(amount(r, 'ABSENCE')).toBe(692.31);
    expect(amount(r, 'OVERTIME')).toBe(86.54);
  });
});
