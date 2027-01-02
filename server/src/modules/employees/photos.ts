import { createHash } from 'node:crypto';
import { extname } from 'node:path';
import type { Device, Employee, Prisma } from '@prisma/client';
import { z } from 'zod';
import { type Db, prisma } from '../../lib/prisma.js';
import { removeFile, type StoredFile, storeBuffer } from '../../lib/uploads.js';
import { getSettings } from '../settings/service.js';

/** How long a device's answer stands. Someone without a photo is looked for more often, as they may have just enrolled. */
const RECHECK_MS = 24 * 3600_000;
const RECHECK_MISSING_MS = 10 * 60_000;
const PER_REQUEST = 20;

export const photoInclude = { photo: { select: { hash: true, isManual: true } } } satisfies Prisma.EmployeeInclude;
type StoredPhoto = { hash: string | null; isManual: boolean } | null;
/** What a screen needs: a value that changes with the picture, and where the picture came from. */
export const presentPhoto = (photo: StoredPhoto) => (photo?.hash ? { version: photo.hash.slice(0, 12), fromDevice: !photo.isManual } : null);

const isJpeg = (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const discard = async (storedName: string | null | undefined) => {
  if (storedName) await removeFile(storedName);
};

/** Numbers on this device whose user photo is wanted. A photo that HR chose or removed is left alone. */
export const photosWanted = async (device: Pick<Device, 'id' | 'branchId'>, now = new Date()): Promise<string[]> => {
  if (!(await getSettings()).deviceUserPhotos) return [];
  const employees = await prisma.employee.findMany({
    where: {
      branchId: device.branchId, deviceUserId: { not: null }, status: { not: 'TERMINATED' },
      AND: [
        { OR: [{ photo: null }, { photo: { isManual: false, OR: [{ hash: null }, { deviceId: null }, { deviceId: device.id }] } }] },
        { photoChecks: { none: { deviceId: device.id, checkedAt: { gt: new Date(now.getTime() - RECHECK_MISSING_MS) } } } },
        { OR: [{ photo: null }, { photo: { hash: null } }, { photoChecks: { none: { deviceId: device.id, checkedAt: { gt: new Date(now.getTime() - RECHECK_MS) } } } }] },
      ],
    },
    select: { deviceUserId: true }, orderBy: { code: 'asc' }, take: PER_REQUEST,
  });
  return employees.map((e) => e.deviceUserId!);
};

export const devicePhotoSchema = z.object({
  deviceId: z.uuid(),
  deviceUserId: z.string().min(1).max(20),
  /** Null when the device has no photo of this user. */
  photo: z.base64().max(700_000).nullable(),
});

/** Takes a user photo from a device. Returns whether the profile changed. */
export const receiveDevicePhoto = async (device: Pick<Device, 'id' | 'branchId'>, deviceUserId: string, photo: Buffer | null): Promise<boolean> => {
  if (!(await getSettings()).deviceUserPhotos) return false;
  const employee = await prisma.employee.findFirst({ where: { branchId: device.branchId, deviceUserId }, include: { photo: true } });
  // The number may have been given to someone else, or HR may have chosen a photo, since it was asked for.
  if (!employee || employee.photo?.isManual) return false;
  const key = { employeeId: employee.id, deviceId: device.id };
  const checkedAt = new Date();
  const check = (db: Db) => db.devicePhotoCheck.upsert({ where: { employeeId_deviceId: key }, create: { ...key, checkedAt }, update: { checkedAt } });

  const before = employee.photo;
  // A picture this system cannot show counts as none, or it would be asked for again and again.
  if (photo && !isJpeg(photo)) photo = null;
  const hash = photo && createHash('sha256').update(photo).digest('hex');
  const fromElsewhere = before?.hash && before.deviceId && before.deviceId !== device.id;
  if (!photo || !hash || before?.hash === hash || fromElsewhere) {
    await check(prisma);
    return false;
  }
  const file = await storeBuffer(photo, `${deviceUserId}.jpg`, ['image/jpeg']);
  const data = { storedName: file.storedName, mimeType: file.mimeType, hash, deviceId: device.id };
  try {
    await prisma.$transaction(async (tx) => {
      await tx.employeePhoto.upsert({ where: { employeeId: employee.id }, create: { employeeId: employee.id, ...data }, update: data });
      await check(tx);
    });
  } catch (e) {
    await discard(file.storedName);
    throw e;
  }
  await discard(before?.storedName);
  return true;
};

/** HR's own choice: a picture, or none. Either way the device no longer decides. */
export const setManualPhoto = async (db: Db, employeeId: string, file: (StoredFile & { content: Buffer }) | null) => {
  const before = await db.employeePhoto.findUnique({ where: { employeeId } });
  const data = {
    storedName: file?.storedName ?? null, mimeType: file?.mimeType ?? null, deviceId: null, isManual: true,
    hash: file ? createHash('sha256').update(file.content).digest('hex') : null,
  };
  await db.employeePhoto.upsert({ where: { employeeId }, create: { employeeId, ...data }, update: data });
  return before?.storedName ?? null;
};

/** Starts over with the device's photo. Returns the file to delete once the change is committed. */
export const resetPhoto = async (db: Db, employeeId: string) => {
  const before = await db.employeePhoto.findUnique({ where: { employeeId } });
  await db.employeePhoto.deleteMany({ where: { employeeId } });
  await db.devicePhotoCheck.deleteMany({ where: { employeeId } });
  return before?.storedName ?? null;
};

/** A photo taken under another number may show another person. */
export const dropPhotoOfOldNumber = async (db: Db, before: Employee, after: Employee) => {
  if (before.deviceUserId === after.deviceUserId && before.branchId === after.branchId) return null;
  const photo = await db.employeePhoto.findUnique({ where: { employeeId: after.id } });
  if (photo?.isManual) return null;
  return resetPhoto(db, after.id);
};

export const photoName = (employee: Employee, storedName: string) => `${employee.code}${extname(storedName)}`;
