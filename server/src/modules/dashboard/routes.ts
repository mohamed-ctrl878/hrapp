import { Router } from 'express';
import { z } from 'zod';
import { cached } from '../../lib/cache.js';
import { assertBranch } from '../../lib/scope.js';
import { authorize } from '../../middleware/auth.js';
import { dashboard } from './service.js';

const CACHE_SECONDS = 20;

export const dashboardRoutes = () => {
  const router = Router();
  router.get('/kpis', authorize('dashboard.read'), async (req, res) => {
    const { branchId } = z.object({ branchId: z.uuid().optional() }).parse(req.query);
    if (branchId) assertBranch(req, branchId);
    const branch = req.scope === 'all' ? (branchId ?? null) : req.user.branchId!;
    // The branch is part of the key, so no one is served another branch's figures.
    res.json({ data: await cached(`dashboard:${branch ?? 'all'}`, CACHE_SECONDS, () => dashboard(branch)) });
  });
  return router;
};
