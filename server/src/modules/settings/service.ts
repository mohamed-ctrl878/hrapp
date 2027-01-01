import { z } from 'zod';
import { type Db, prisma } from '../../lib/prisma.js';

/** Every setting with its default. Add a rule here and it appears in the API. */
export const settingsSchema = z.object({
  branchManagerCanApprovePenalties: z.boolean().default(true),
  /** Daily rate = base salary / this. */
  payrollDaysPerMonth: z.number().int().min(20).max(31).default(30),
  workHoursPerDay: z.number().min(1).max(24).default(8),
  overtimeRate: z.number().min(0).max(5).default(1.5),
  /** A punch this soon after check-in is a repeat, not a check-out. */
  duplicatePunchMinutes: z.number().int().min(1).max(240).default(5),
  /** A device clock further off than this raises a warning, and its punches from the future do not count. */
  deviceClockToleranceMinutes: z.number().int().min(1).max(60).default(5),
  /** Overtime shorter than this is ignored. */
  overtimeThresholdMinutes: z.number().int().min(0).max(240).default(30),
  /** Days of pay lost for each day of absence without leave. */
  absenceDeductionDays: z.number().min(0).max(5).default(1),
});

export type Settings = z.infer<typeof settingsSchema>;

export const getSettings = async (db: Db = prisma): Promise<Settings> => {
  const rows = await db.setting.findMany();
  return settingsSchema.parse(Object.fromEntries(rows.map((r) => [r.key, r.value])));
};
