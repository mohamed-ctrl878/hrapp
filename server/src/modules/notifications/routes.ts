import { Router } from 'express';
import { notFound } from '../../lib/errors.js';
import { idParam, paged, paginationSchema, toSkipTake } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';

/** Every signed-in user has their own notifications, so no permission is needed. */
export const notificationRoutes = () => {
  const router = Router();

  router.get('/', async (req, res) => {
    const q = paginationSchema.parse(req.query);
    const where = { userId: req.user.id };
    const [rows, total, unread] = await Promise.all([
      prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, ...toSkipTake(q) }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { ...where, readAt: null } }),
    ]);
    const body = paged(rows, total, q);
    res.json({ ...body, meta: { ...body.meta, unread } });
  });

  router.post('/read-all', async (req, res) => {
    await prisma.notification.updateMany({ where: { userId: req.user.id, readAt: null }, data: { readAt: new Date() } });
    res.status(204).end();
  });

  router.post('/:id/read', async (req, res) => {
    const { count } = await prisma.notification.updateMany({ where: { id: idParam(req.params), userId: req.user.id }, data: { readAt: new Date() } });
    if (!count) throw notFound('Notification');
    res.status(204).end();
  });

  return router;
};
