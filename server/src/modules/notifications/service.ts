import type { Prisma, Role } from '@prisma/client';
import { logger } from '../../lib/logger.js';
import { prisma } from '../../lib/prisma.js';
import { emitTo } from '../../lib/realtime.js';

export type NotificationType = 
  | 'DEVICE_OFFLINE' | 'DEVICE_ONLINE' | 'DEVICE_CLOCK_AHEAD' | 'DEVICE_CLOCK_BEHIND'
  | 'LEAVE_REQUESTED' | 'LEAVE_APPROVED' | 'LEAVE_REJECTED' | 'LEAVE_CANCELLED'
  | 'PERMISSION_REQUESTED' | 'PERMISSION_APPROVED' | 'PERMISSION_REJECTED' | 'PERMISSION_CANCELLED'
  | 'PENALTY_REQUESTED' | 'PENALTY_RULES_PENDING' | 'PENALTY_APPROVED' | 'PENALTY_CANCELLED'
  | 'PAYROLL_PROCESSED' | 'PAYSLIP_READY';

const ids = async (where: Prisma.UserWhereInput) => (await prisma.user.findMany({ where: { AND: [{ isActive: true }, where] }, select: { id: true } })).map((u) => u.id);

export const usersWithRole = (...roles: Role[]) => ids({ role: { in: roles } });
/** HR, plus the managers of one branch. */
export const approversFor = (branchId: string) => ids({ OR: [{ role: 'HR_MANAGER' }, { role: 'BRANCH_MANAGER', branchId }] });
export const userOfEmployee = (employeeId: string) => ids({ employeeId });

/** Saves and pushes. Call it after the change commits. A failure here never undoes the change. */
export const notify = async (userIds: string[], type: NotificationType, data: Prisma.InputJsonObject) => {
  try {
    const rows = await prisma.notification.createManyAndReturn({ data: [...new Set(userIds)].map((userId) => ({ userId, type, data })) });
    for (const row of rows) emitTo(row.userId, 'notification', row);
  } catch (err) {
    logger.error({ err, type }, 'Notification failed');
  }
};
