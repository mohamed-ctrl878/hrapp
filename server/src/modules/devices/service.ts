import type { Employee } from '@prisma/client';
import { DateTime } from 'luxon';
import { z } from 'zod';
import { config } from '../../config.js';
import { conflict, notFound } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { recomputePunches } from '../attendance/service.js';
import { notify, usersWithRole } from '../notifications/service.js';

export const punchBatchSchema = z.object({
  deviceId: z.uuid(),
  /** False when the service could not reach the device. */
  reachable: z.boolean().default(true),
  error: z.string().max(500).nullish(),
  /** True on the last batch of a full read, which answers a "sync now" request. */
  fullSyncDone: z.boolean().default(false),
  /** Times are the device's own clock, without a zone. They are read in the branch's zone. */
  punches: z.array(z.object({ deviceUserId: z.string().min(1).max(20), timestamp: z.iso.datetime({ local: true, offset: false }) })).max(1000).default([]),
});
export type PunchBatch = z.infer<typeof punchBatchSchema>;

/** Called only when the status changes, so a dead device sends one notification and not one per poll. */
const announce = async (type: 'DEVICE_OFFLINE' | 'DEVICE_ONLINE', d: { id: string; name: string }) =>
  notify(await usersWithRole('HR_MANAGER', 'SYSTEM_ADMIN'), type, { deviceId: d.id, device: d.name });

/** Device clocks drift a little. Anything further ahead is a wrong clock. */
const CLOCK_TOLERANCE_MS = 10 * 60_000;

export const receivePunches = async (batch: PunchBatch) => {
  const device = await prisma.device.findUnique({ where: { id: batch.deviceId }, include: { branch: true } });
  if (!device) throw notFound('Device');
  if (!device.isActive) throw conflict('DEVICE_INACTIVE', 'This device is turned off in the system');

  const limit = Date.now() + CLOCK_TOLERANCE_MS;
  const parsed = batch.punches.map((p) => ({
    deviceUserId: p.deviceUserId,
    timestamp: DateTime.fromISO(p.timestamp.replace(/Z$/, ''), { zone: device.branch.timezone }).toJSDate(),
  }));
  const valid = parsed.filter((p) => p.timestamp.getTime() <= limit);

  const numbers = [...new Set(valid.map((p) => p.deviceUserId))];
  const employees = await prisma.employee.findMany({
    where: { branchId: device.branchId, deviceUserId: { in: numbers } },
    select: { id: true, deviceUserId: true, hireDate: true },
  });
  const byNumber = new Map(employees.map((e) => [e.deviceUserId, e]));
  // A record from before the hire date belongs to whoever held the number earlier.
  const ownerOf = (p: (typeof valid)[number]) => {
    const e = byNumber.get(p.deviceUserId);
    return e && p.timestamp >= e.hireDate ? e.id : null;
  };

  const inserted = await prisma.attendancePunch.createManyAndReturn({
    data: valid.map((p) => ({ ...p, deviceId: device.id, employeeId: ownerOf(p), source: 'DEVICE' as const })),
    skipDuplicates: true,
    select: { employeeId: true, timestamp: true },
  });
  const now = new Date();
  await prisma.device.update({
    where: { id: device.id },
    data: {
      isOnline: batch.reachable,
      lastError: batch.reachable ? null : (batch.error ?? 'Unreachable'),
      ...(batch.reachable && { lastSeenAt: now, lastSyncAt: now }),
      ...(batch.fullSyncDone && { syncRequestedAt: null }),
    },
  });
  if (device.isOnline && !batch.reachable) await announce('DEVICE_OFFLINE', device);
  // A first contact is not a recovery.
  if (!device.isOnline && batch.reachable && device.lastSeenAt) await announce('DEVICE_ONLINE', device);
  await recomputePunches(inserted);

  return {
    received: batch.punches.length,
    inserted: inserted.length,
    duplicates: valid.length - inserted.length,
    unmatched: inserted.filter((p) => !p.employeeId).length,
    rejected: parsed.length - valid.length,
    syncRequested: !batch.fullSyncDone && device.syncRequestedAt !== null,
  };
};

/** Gives an employee the punches their device number made before it was linked to them. */
export const attachUnmatched = async (e: Pick<Employee, 'id' | 'branchId' | 'deviceUserId' | 'hireDate'>) => {
  if (!e.deviceUserId) return;
  const attached = await prisma.attendancePunch.updateManyAndReturn({
    where: { employeeId: null, deviceUserId: e.deviceUserId, device: { branchId: e.branchId }, timestamp: { gte: e.hireDate } },
    data: { employeeId: e.id },
    select: { employeeId: true, timestamp: true },
  });
  await recomputePunches(attached);
};

/** Returns the devices that just went offline. */
export const markSilentDevicesOffline = async (now = new Date()) => {
  const cutoff = new Date(now.getTime() - config.DEVICE_OFFLINE_MINUTES * 60_000);
  const gone = await prisma.device.updateManyAndReturn({
    where: { isOnline: true, lastSeenAt: { lt: cutoff } },
    data: { isOnline: false, lastError: 'No contact from the sync service' },
  });
  for (const d of gone) await announce('DEVICE_OFFLINE', d);
  return gone;
};
