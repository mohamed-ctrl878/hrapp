import { type Request, Router } from 'express';
import { z } from 'zod';
import { audit } from '../../lib/audit.js';
import { crudRoutes } from '../../lib/crud.js';
import { conflict, notFound, unauthorized } from '../../lib/errors.js';
import { idParam } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { nameSchema, optionalText } from '../../lib/schemas.js';
import { hashToken, randomToken } from '../../lib/tokens.js';
import { authorize } from '../../middleware/auth.js';
import { devicePhotoSchema, receiveDevicePhoto } from '../employees/photos.js';
import { punchBatchSchema, receivePunches } from './service.js';

const checkApiKey = async (req: Request) => {
  const key = req.header('x-api-key');
  const found = key && (await prisma.apiKey.findUnique({ where: { keyHash: hashToken(key) } }));
  if (!found || found.revokedAt) throw unauthorized('BAD_API_KEY', 'The API key is missing, wrong, or revoked');
  await prisma.apiKey.update({ where: { id: found.id }, data: { lastUsedAt: new Date() } });
};

/** What an API key opens: sending punches, and the user photos that the answer to them asks for. */
export const syncRoutes = (router: Router) => {
  router.post('/attendance/punch', async (req, res) => {
    await checkApiKey(req);
    res.json({ data: await receivePunches(punchBatchSchema.parse(req.body)) });
  });

  router.post('/attendance/photo', async (req, res) => {
    await checkApiKey(req);
    const { deviceId, deviceUserId, photo } = devicePhotoSchema.parse(req.body);
    const device = await prisma.device.findUnique({ where: { id: deviceId } });
    if (!device) throw notFound('Device');
    if (!device.isActive) throw conflict('DEVICE_INACTIVE', 'This device is turned off in the system');
    res.json({ data: { changed: await receiveDevicePhoto(device, deviceUserId, photo === null ? null : Buffer.from(photo, 'base64')) } });
  });
};

export const deviceRoutes = () => {
  const router = Router();

  /** Device numbers that no employee has, so HR can link them. */
  router.get('/unmatched', authorize('devices.read'), async (_req, res) => {
    const groups = await prisma.attendancePunch.groupBy({
      by: ['deviceId', 'deviceUserId'], where: { employeeId: null }, _count: true, _max: { timestamp: true }, orderBy: { _count: { deviceId: 'desc' } }, take: 200,
    });
    const devices = await prisma.device.findMany({ where: { id: { in: groups.flatMap((g) => g.deviceId ?? []) } }, include: { branch: { select: { id: true, name: true, nameEn: true } } } });
    res.json({
      data: groups.map((g) => {
        const d = devices.find((x) => x.id === g.deviceId);
        return { id: `${g.deviceId}:${g.deviceUserId}`, device: d && { id: d.id, name: d.name, branch: d.branch }, deviceUserId: g.deviceUserId, count: g._count, lastPunch: g._max.timestamp };
      }),
    });
  });

  router.post('/:id/sync', authorize('devices.manage'), async (req, res) => {
    const device = await prisma.device.findUniqueOrThrow({ where: { id: idParam(req.params) } });
    if (!device.isActive) throw conflict('DEVICE_INACTIVE', 'This device is turned off in the system');
    await prisma.$transaction(async (tx) => {
      await tx.device.update({ where: { id: device.id }, data: { syncRequestedAt: new Date() } });
      await audit(tx, req, { action: 'SYNC_REQUEST', entity: 'Device', entityId: device.id });
    });
    // The service picks this up on its next report, within seconds.
    res.status(202).json({ data: { requested: true } });
  });

  router.use(
    crudRoutes({
      entity: 'Device',
      delegate: (db) => db.device,
      schema: z.object({
        branchId: z.uuid(),
        name: nameSchema,
        ip: z.ipv4(),
        port: z.number().int().min(1).max(65535).optional(),
        serialNumber: optionalText,
        isActive: z.boolean().optional(),
      }),
      read: 'devices.read',
      write: 'devices.manage',
      include: { branch: { select: { id: true, name: true, nameEn: true } } },
      check: async (d, _req, before) => {
        // Punch times and owners were resolved through the old branch.
        if (before && d.branchId !== before.branchId && (await prisma.attendancePunch.count({ where: { deviceId: before.id } }))) {
          throw conflict('DEVICE_HAS_RECORDS', 'This device already has records in its branch. Add it as a new device instead.');
        }
      },
    }),
  );
  return router;
};

export const apiKeyRoutes = () => {
  const router = Router();
  router.use(authorize('devices.manage'));
  const select = { id: true, name: true, prefix: true, lastUsedAt: true, revokedAt: true, createdAt: true } as const;

  router.get('/', async (_req, res) => {
    res.json({ data: await prisma.apiKey.findMany({ select, orderBy: { createdAt: 'desc' } }) });
  });

  router.post('/', async (req, res) => {
    const { name } = z.object({ name: nameSchema }).parse(req.body);
    const key = `hrk_${randomToken()}`;
    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.apiKey.create({ data: { name, prefix: key.slice(0, 10), keyHash: hashToken(key) }, select });
      await audit(tx, req, { action: 'CREATE', entity: 'ApiKey', entityId: row.id, after: row });
      return row;
    });
    // The only time the full key is ever shown.
    res.status(201).json({ data: { ...created, key } });
  });

  router.delete('/:id', async (req, res) => {
    const id = idParam(req.params);
    await prisma.$transaction(async (tx) => {
      await tx.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
      await audit(tx, req, { action: 'REVOKE', entity: 'ApiKey', entityId: id });
    });
    res.status(204).end();
  });
  return router;
};
