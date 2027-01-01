import { z } from 'zod';
import { crudRoutes } from '../../lib/crud.js';
import { moneySchema, monthSchema, nameSchema, optionalText } from '../../lib/schemas.js';
import { assertDepartment } from '../../lib/scope.js';
import { badRequest } from '../../lib/errors.js';

const limit = z.number().int().min(0).max(31);
const named = { select: { id: true, name: true, nameEn: true } } as const;

/** Rewards take effect only through payroll, so changing one never reaches a locked month. */
export const rewardRoutes = () =>
  crudRoutes({
    entity: 'AttendanceReward',
    delegate: (db) => db.attendanceReward,
    schema: z.object({
      name: nameSchema, nameEn: optionalText, method: z.enum(['DAYS', 'FIXED']), value: moneySchema.positive(),
      maxLateDays: limit, maxAbsentDays: limit, maxLeaveDays: limit.nullish(),
      branchId: z.uuid().nullish(), departmentId: z.uuid().nullish(), startMonth: monthSchema, isActive: z.boolean().optional(),
    }),
    read: 'payroll.manage',
    write: 'payroll.manage',
    include: { branch: named, department: named },
    check: async (r) => {
      if (r.method === 'DAYS' && Number(r.value) > 30) throw badRequest('PENALTY_VALUE', 'A reward cannot exceed 30 days');
      await assertDepartment(r);
    },
  });
