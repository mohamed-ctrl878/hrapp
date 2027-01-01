import { Router } from 'express';
import { audit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { authorize } from '../../middleware/auth.js';
import { getSettings, settingsSchema } from './service.js';

export const settingsRoutes = () => {
  const router = Router();
  router.use(authorize('settings.manage'));

  router.get('/', async (_req, res) => {
    res.json({ data: await getSettings() });
  });

  router.put('/', async (req, res) => {
    const before = await getSettings();
    // Merged first: parsing a partial body directly would fill the gaps with defaults.
    const after = settingsSchema.strict().parse({ ...before, ...req.body });
    await prisma.$transaction(async (tx) => {
      for (const [key, value] of Object.entries(after)) {
        await tx.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
      }
      await audit(tx, req, { action: 'UPDATE', entity: 'Setting', before, after });
    });
    res.json({ data: after });
  });

  return router;
};
