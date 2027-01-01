import { Prisma } from '@prisma/client';
import type { Request } from 'express';
import type { Db } from './prisma.js';

const SECRET_KEYS = new Set(['passwordHash', 'password', 'tokenHash', 'keyHash']);

const toJson = (value: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull =>
  value === undefined || value === null
    ? Prisma.DbNull
    : (JSON.parse(JSON.stringify(value, (k, v) => (SECRET_KEYS.has(k) ? undefined : v))) as Prisma.InputJsonValue);

export interface AuditEntry {
  action: string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
}

/** Pass the transaction client so the entry commits or rolls back with the change it describes. */
export const audit = (db: Db, req: Pick<Request, 'user' | 'ip'>, entry: AuditEntry) =>
  db.auditLog.create({
    data: {
      userId: req.user.id,
      userName: req.user.name,
      ip: req.ip,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      before: toJson(entry.before),
      after: toJson(entry.after),
    },
  });
