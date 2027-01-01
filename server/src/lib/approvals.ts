import type { RequestStatus } from '@prisma/client';
import type { Request } from 'express';
import { conflict, forbidden, notFound } from './errors.js';

interface Decidable { employeeId: string; status: RequestStatus }

/** Checks who decides and from which states. Shared by everything that follows request → decision. */
export function assertDecision(req: Pick<Request, 'user' | 'scope'>, row: Decidable | null, next: RequestStatus, entity: string): asserts row is Decidable {
  if (!row) throw notFound(entity);
  const own = row.employeeId === req.user.employeeId;
  if (next === 'CANCELLED') {
    // Employees may withdraw a pending request. Undoing an approval is up to a manager.
    const allowed = row.status === 'PENDING' || (row.status === 'APPROVED' && req.scope !== 'self' && !(own && req.scope === 'branch'));
    if (!allowed) throw conflict('NOT_CANCELLABLE', 'This request can no longer be cancelled');
    return;
  }
  if (own && req.scope === 'branch') throw forbidden('OWN_REQUEST', 'Someone else must decide your request');
  if (row.status !== 'PENDING') throw conflict('ALREADY_DECIDED', 'This request has already been decided');
}

export const decision = (req: Pick<Request, 'user'>, status: RequestStatus, note?: string | null) => ({
  status, decidedById: req.user.id, decidedAt: new Date(), decisionNote: note,
});
