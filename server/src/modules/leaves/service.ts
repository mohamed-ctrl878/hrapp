import type { Prisma } from '@prisma/client';
import { eachDay } from '../../lib/dates.js';
import { conflict } from '../../lib/errors.js';
import { type Db, prisma } from '../../lib/prisma.js';
import { loadPlanner } from '../schedules/plan.js';

/** Serialises changes to one employee's requests, so two cannot both pass the same check. */
export const lockEmployee = (tx: Prisma.TransactionClient, employeeId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(7202, hashtext(${employeeId}))`;

export const countWorkDays = async (employeeId: string, from: Date, to: Date) => {
  const employee = await prisma.employee.findUniqueOrThrow({ where: { id: employeeId }, include: { branch: true } });
  const planOf = await loadPlanner([employee], from, to);
  return eachDay(from, to).filter((d) => planOf(employee, d).type === 'WORK').length;
};

export const balancesOf = async (employeeId: string, year: number, db: Db = prisma) => {
  const [types, rows] = await Promise.all([
    db.leaveType.findMany({ orderBy: { name: 'asc' } }),
    db.leaveBalance.findMany({ where: { employeeId, year } }),
  ]);
  return types.flatMap((type) => {
    const row = rows.find((r) => r.leaveTypeId === type.id);
    if (!row && !type.isActive) return [];
    const entitled = row?.entitled ?? type.annualDays;
    const used = row?.used ?? 0;
    const limited = type.annualDays !== null;
    return [{ leaveType: type, year, entitled: limited ? entitled : null, used, remaining: limited ? (entitled ?? 0) - used : null }];
  });
};

export const assertBalance = async (db: Db, employeeId: string, leaveTypeId: string, year: number, days: number) => {
  const balance = (await balancesOf(employeeId, year, db)).find((b) => b.leaveType.id === leaveTypeId);
  if (balance && balance.remaining !== null && balance.remaining < days) {
    throw conflict('INSUFFICIENT_BALANCE', `Only ${balance.remaining} days are left`);
  }
};

/** Adds used days, or returns them when negative. */
export const useBalance = async (db: Db, r: { employeeId: string; leaveTypeId: string; startDate: Date }, days: number) => {
  const key = { employeeId: r.employeeId, leaveTypeId: r.leaveTypeId, year: r.startDate.getUTCFullYear() };
  const type = await db.leaveType.findUniqueOrThrow({ where: { id: r.leaveTypeId } });
  await db.leaveBalance.upsert({
    where: { employeeId_leaveTypeId_year: key },
    create: { ...key, entitled: type.annualDays ?? 0, used: days },
    update: { used: { increment: days } },
  });
};
