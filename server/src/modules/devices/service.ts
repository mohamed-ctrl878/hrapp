import type { Employee } from '@prisma/client';
import { DateTime } from 'luxon';
import { z } from 'zod';
import { config } from '../../config.js';
import { conflict, notFound } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { recomputePunches } from '../attendance/service.js';
import { photosWanted } from '../employees/photos.js';
import { notify, usersWithRole } from '../notifications/service.js';
import { getSettings } from '../settings/service.js';

export const punchBatchSchema = z.object({
  deviceId: z.uuid(),
  /** False when the service could not reach the device. */
  reachable: z.boolean().default(true),
  error: z.string().max(500).nullish(),
  /** True on the last batch of a full read, which answers a "sync now" request. */
  fullSyncDone: z.boolean().default(false),
  /** The device's own clock right now, without a zone. */
  clock: z.iso.datetime({ local: true, offset: false }).nullish(),
  /** Times are the device's own clock, without a zone. They are read in the branch's zone. */
  punches: z.array(z.object({ deviceUserId: z.string().min(1).max(20), timestamp: z.iso.datetime({ local: true, offset: false }) })).max(1000).default([]),
});
export type PunchBatch = z.infer<typeof punchBatchSchema>;

/** Called only when the status changes, so a dead device sends one notification and not one per poll. */
const announce = async (type: 'DEVICE_OFFLINE' | 'DEVICE_ONLINE' | 'DEVICE_CLOCK_AHEAD' | 'DEVICE_CLOCK_BEHIND', d: { id: string; name: string }, extra = {}) =>
  notify(await usersWithRole('HR_MANAGER', 'SYSTEM_ADMIN'), type, { deviceId: d.id, device: d.name, ...extra });

/** Marks punches set aside by the system and not by a person. */
export const CLOCK_REASON = 'DEVICE_CLOCK';

export const receivePunches = async (batch: PunchBatch) => {
  const device = await prisma.device.findUnique({ where: { id: batch.deviceId }, include: { branch: true } });
  if (!device) throw notFound('Device');
  if (!device.isActive) throw conflict('DEVICE_INACTIVE', 'This device is turned off in the system');

  const { deviceClockToleranceMinutes: tolerance } = await getSettings();
  const now = new Date();
  const toInstant = (clock: string) => DateTime.fromISO(clock.replace(/Z$/, ''), { zone: device.branch.timezone }).toJSDate();
  const minutesAhead = (t: Date) => Math.round((t.getTime() - now.getTime()) / 60_000);
  const parsed = batch.punches.map((p) => ({ deviceUserId: p.deviceUserId, timestamp: toInstant(p.timestamp) }));
  const fromFuture = (p: { timestamp: Date }) => minutesAhead(p.timestamp) > tolerance;
  const future = parsed.filter(fromFuture);

  const numbers = [...new Set(parsed.map((p) => p.deviceUserId))];
  const employees = await prisma.employee.findMany({
    where: { branchId: device.branchId, deviceUserId: { in: numbers } },
    select: { id: true, deviceUserId: true, hireDate: true },
  });
  const byNumber = new Map(employees.map((e) => [e.deviceUserId, e]));
  // A record from before the hire date belongs to whoever held the number earlier.
  const ownerOf = (p: (typeof parsed)[number]) => {
    const e = byNumber.get(p.deviceUserId);
    return e && p.timestamp >= e.hireDate ? e.id : null;
  };

  const inserted = await prisma.attendancePunch.createManyAndReturn({
    data: parsed.map((p) => ({
      ...p, deviceId: device.id, employeeId: ownerOf(p), source: 'DEVICE' as const,
      // Kept for HR to see, but never counted. Otherwise a later full read would take them in at the wrong time.
      ...(fromFuture(p) && { excludedAt: now, excludeReason: CLOCK_REASON }),
    })),
    skipDuplicates: true,
    select: { employeeId: true, timestamp: true, excludedAt: true },
  });
  const counted = inserted.filter((p) => !p.excludedAt);

  // A device that does not tell its time is still caught when a punch arrives from the future.
  const offset = batch.clock ? minutesAhead(toInstant(batch.clock)) : future.length ? Math.max(...future.map((p) => minutesAhead(p.timestamp))) : undefined;
  const wrongBy = offset !== undefined && Math.abs(offset) > tolerance ? offset : null;
  // Only the device's own clock proves that it is right again, or a fresh punch where it has none.
  const clockKnown = offset !== undefined || counted.some((p) => Math.abs(minutesAhead(p.timestamp)) <= tolerance);
  await prisma.device.update({
    where: { id: device.id },
    data: {
      isOnline: batch.reachable,
      lastError: batch.reachable ? null : (batch.error ?? 'Unreachable'),
      ...(clockKnown && { clockOffsetMinutes: wrongBy }),
      ...(batch.reachable && { lastSeenAt: now, lastSyncAt: now }),
      ...(batch.fullSyncDone && { syncRequestedAt: null }),
    },
  });
  if (device.isOnline && !batch.reachable) await announce('DEVICE_OFFLINE', device);
  // A first contact is not a recovery.
  if (!device.isOnline && batch.reachable && device.lastSeenAt) await announce('DEVICE_ONLINE', device);
  if (wrongBy !== null && device.clockOffsetMinutes === null) {
    await announce(wrongBy > 0 ? 'DEVICE_CLOCK_AHEAD' : 'DEVICE_CLOCK_BEHIND', device, { minutes: Math.abs(wrongBy) });
  }
  await recomputePunches(counted);

  return {
    received: batch.punches.length,
    inserted: counted.length,
    duplicates: parsed.length - inserted.length,
    unmatched: counted.filter((p) => !p.employeeId).length,
    rejected: inserted.length - counted.length,
    syncRequested: !batch.fullSyncDone && device.syncRequestedAt !== null,
    // Asked for on the report that ends a poll, not on every batch.
    photosWanted: batch.reachable && !batch.punches.length ? await photosWanted(device) : [],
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
