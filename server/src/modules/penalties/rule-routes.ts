import { RepeatPeriod, ViolationTrigger } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../../config.js';
import { audit } from '../../lib/audit.js';
import { crudRoutes } from '../../lib/crud.js';
import { addDays, todayIn } from '../../lib/dates.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { idParam } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { dateSchema, monthSchema, nameSchema } from '../../lib/schemas.js';
import { authorize } from '../../middleware/auth.js';
import { monthEnd } from '../payroll/service.js';
import { applyRules, previewRule, type Rule, ruleInclude } from './rules.js';

const schema = z.object({
  name: nameSchema,
  trigger: z.enum(ViolationTrigger),
  minMinutes: z.number().int().min(1).max(1440).optional(),
  branchId: z.uuid().nullish(),
  departmentId: z.uuid().nullish(),
  period: z.enum(RepeatPeriod),
  autoApprove: z.boolean(),
  replacesTime: z.boolean(),
  startDate: dateSchema,
  isActive: z.boolean().optional(),
  /** Penalty types in order: the first time, the second, and so on. */
  steps: z.array(z.uuid()).min(1).max(6),
});
const stepIds = (steps: unknown) => (steps as (string | { penaltyTypeId: string })[]).map((s) => (typeof s === 'string' ? s : s.penaltyTypeId));

export const penaltyRuleRoutes = () => {
  const router = Router();

  /** Looks at last month and this one now, without waiting for the delay. */
  router.post('/apply', authorize('penalties.configure'), async (req, res) => {
    const today = todayIn(config.DEFAULT_TIMEZONE);
    const result = await applyRules(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1)), addDays(today, 1), { skipDelay: true });
    await audit(prisma, req, { action: 'APPLY', entity: 'PenaltyRule', after: result });
    res.json({ data: result });
  });

  router.get('/:id/preview', authorize('penalties.configure'), async (req, res) => {
    const { month } = z.object({ month: monthSchema }).parse(req.query);
    const rule = await prisma.penaltyRule.findUnique({ where: { id: idParam(req.params) }, include: ruleInclude });
    if (!rule) throw notFound('PenaltyRule');
    res.json({ data: await previewRule(rule, month, monthEnd(month)) });
  });

  router.use(crudRoutes({
    entity: 'PenaltyRule',
    delegate: (db) => db.penaltyRule,
    schema,
    read: 'penalties.configure',
    write: 'penalties.configure',
    include: ruleInclude,
    orderBy: [{ trigger: 'asc' }, { minMinutes: 'asc' }, { name: 'asc' }],
    toData: ({ steps, ...rest }, before) => ({
      ...rest,
      ...(steps && { steps: { ...(before && { deleteMany: {} }), create: steps.map((penaltyTypeId, order) => ({ penaltyTypeId, order })) } }),
    }),
    check: async (rule, _req, before) => {
      const ids = stepIds(rule.steps);
      const kept = new Set((before as Rule | undefined)?.steps.map((s) => s.penaltyTypeId));
      const types = await prisma.penaltyType.findMany({ where: { id: { in: ids } } });
      if (!ids.every((id) => types.some((t) => t.id === id && (t.isActive || kept.has(id))))) throw badRequest('PENALTY_TYPE_UNAVAILABLE', 'This penalty type is not available');
      if (rule.departmentId) {
        const department = await prisma.department.findUnique({ where: { id: rule.departmentId } });
        if (!department || department.branchId !== rule.branchId) throw badRequest('DEPARTMENT_MISMATCH', 'The department belongs to another branch');
      }
    },
  }));
  return router;
};
