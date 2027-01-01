import type { ComponentType, PenaltyMethod } from '@prisma/client';
import type { Settings } from '../settings/service.js';

export type LineKind =
  | 'BASE' | 'ALLOWANCE' | 'INCENTIVE' | 'OVERTIME'
  | 'ABSENCE' | 'UNPAID_LEAVE' | 'LATENESS' | 'PENALTY' | 'DEDUCTION' | 'ADVANCE';

/** One amount on a payslip. Always positive; the kind says whether it adds or subtracts. */
export interface PayLine {
  kind: LineKind;
  amount: number;
  /** Days or minutes, where the amount comes from a quantity. */
  quantity?: number;
  label?: string;
  labelEn?: string | null;
  /** The penalty or installment behind the line. */
  refId?: string;
}

export interface PayInput {
  baseSalary: number;
  /** Calendar days in the month, and how many of them the person was employed. */
  daysInMonth: number;
  employedDays: number;
  components: { type: ComponentType; name: string; nameEn: string | null; amount: number }[];
  attendance: { absentDays: number; unpaidLeaveDays: number; lateMinutes: number; overtimeMinutes: number };
  penalties: { id: string; name: string; nameEn: string | null; method: PenaltyMethod; value: number }[];
  /** Attendance rewards this person has earned. Only the largest is paid. */
  rewards: { name: string; nameEn: string | null; method: PenaltyMethod; value: number }[];
  installments: { id: string; amount: number }[];
}

export interface PayResult { lines: PayLine[]; earnings: number; deductions: number; net: number; shortfall: number }

const EARNINGS: LineKind[] = ['BASE', 'ALLOWANCE', 'INCENTIVE', 'OVERTIME'];
export const isEarning = (kind: LineKind) => EARNINGS.includes(kind);

/** Works in whole cents, rounding each line once, so the lines always add up to the totals. */
export const calculatePay = (input: PayInput, rules: Settings): PayResult => {
  const cents = (n: number) => Math.round(n * 100);
  const share = input.employedDays / input.daysInMonth;
  const daily = input.baseSalary / rules.payrollDaysPerMonth;
  const perMinute = daily / rules.workHoursPerDay / 60;
  const lines: (PayLine & { cents: number })[] = [];
  const add = (kind: LineKind, amount: number, extra: Partial<PayLine> = {}) => {
    const c = cents(amount);
    if (c > 0) lines.push({ kind, amount: c / 100, cents: c, ...extra });
  };
  const sum = (earning: boolean) => lines.filter((l) => isEarning(l.kind) === earning).reduce((n, l) => n + l.cents, 0);

  add('BASE', input.baseSalary * share, share < 1 ? { quantity: input.employedDays } : {});
  for (const c of input.components.filter((x) => x.type !== 'DEDUCTION')) {
    // An incentive is a decision about the month. An allowance follows the days worked.
    add(c.type as LineKind, c.type === 'ALLOWANCE' ? c.amount * share : c.amount, { label: c.name, labelEn: c.nameEn });
  }
  const [reward] = input.rewards.map((r) => ({ ...r, amount: r.method === 'DAYS' ? r.value * daily : r.value })).sort((a, b) => b.amount - a.amount);
  if (reward) add('INCENTIVE', reward.amount, { label: reward.name, labelEn: reward.nameEn });
  const { absentDays, unpaidLeaveDays, lateMinutes, overtimeMinutes } = input.attendance;
  add('OVERTIME', overtimeMinutes * perMinute * rules.overtimeRate, { quantity: overtimeMinutes });

  add('ABSENCE', absentDays * rules.absenceDeductionDays * daily, { quantity: absentDays });
  add('UNPAID_LEAVE', unpaidLeaveDays * daily, { quantity: unpaidLeaveDays });
  add('LATENESS', lateMinutes * perMinute * rules.latenessDeductionRate, { quantity: lateMinutes });
  for (const p of input.penalties) {
    if (p.method === 'WARNING') continue;
    add('PENALTY', p.method === 'DAYS' ? p.value * daily : p.value, { label: p.name, labelEn: p.nameEn, refId: p.id, ...(p.method === 'DAYS' && { quantity: p.value }) });
  }
  for (const c of input.components.filter((x) => x.type === 'DEDUCTION')) add('DEDUCTION', c.amount, { label: c.name, labelEn: c.nameEn });

  // An installment that pay cannot cover is left for next month, never lost.
  for (const i of input.installments) if (cents(i.amount) <= sum(true) - sum(false)) add('ADVANCE', i.amount, { refId: i.id });

  const earnings = sum(true);
  const deductions = sum(false);
  return {
    lines: lines.map(({ cents: _, ...l }) => l),
    earnings: earnings / 100,
    deductions: deductions / 100,
    net: Math.max(0, earnings - deductions) / 100,
    shortfall: Math.max(0, deductions - earnings) / 100,
  };
};
