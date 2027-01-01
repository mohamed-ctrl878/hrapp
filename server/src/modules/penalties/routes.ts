import { PenaltyMethod, type Prisma, RequestStatus } from '@prisma/client';
import { type Request, Router } from 'express';
import { z } from 'zod';
import { assertDecision, decision } from '../../lib/approvals.js';
import { audit } from '../../lib/audit.js';
import { crudRoutes } from '../../lib/crud.js';
import { isoDate } from '../../lib/dates.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { idParam, paged, paginationSchema, toSkipTake } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { dateSchema, moneySchema, monthSchema, nameSchema, optionalText } from '../../lib/schemas.js';
import { employeeScope, findEmployee } from '../../lib/scope.js';
import { removeFile, sendFile, storeFile, upload } from '../../lib/uploads.js';
import { authorize } from '../../middleware/auth.js';
import { lockEmployee } from '../leaves/service.js';
import { approversFor, notify, userOfEmployee } from '../notifications/service.js';
import { getSettings } from '../settings/service.js';
import { splitInstallments } from './service.js';

const named = { select: { id: true, name: true, nameEn: true } } as const;
const employee = { select: { id: true, code: true, name: true, nameEn: true, branchId: true, branch: named } } as const;
const noteSchema = z.object({ note: optionalText });

const assertValue = (method: PenaltyMethod, value: number) => {
  if (method === 'WARNING' && value !== 0) throw badRequest('WARNING_HAS_VALUE', 'A warning has no deduction');
  if (method !== 'WARNING' && value <= 0) throw badRequest('PENALTY_VALUE', 'Enter a value above zero');
  if (method === 'DAYS' && value > 30) throw badRequest('PENALTY_VALUE', 'A penalty cannot exceed 30 days');
};

export const penaltyTypeRoutes = () =>
  crudRoutes({
    entity: 'PenaltyType',
    delegate: (db) => db.penaltyType,
    schema: z.object({ name: nameSchema, nameEn: optionalText, method: z.enum(PenaltyMethod), value: moneySchema.optional(), isActive: z.boolean().optional() }),
    read: 'penalties.create',
    write: 'penalties.configure',
    check: (t) => assertValue(t.method, Number(t.value ?? 0)),
  });

const include = { employee, penaltyType: named } satisfies Prisma.PenaltyInclude;
const present = <T extends { attachmentStored: string | null }>({ attachmentStored: _, ...rest }: T) => rest;

/** Employees see a penalty only once it is approved. */
const penaltyScope = (req: Request): Prisma.PenaltyWhereInput => ({ employee: employeeScope(req), ...(req.scope === 'self' && { status: 'APPROVED' }) });

export const penaltyRoutes = () => {
  const router = Router();
  const find = async (req: Request) => {
    const row = await prisma.penalty.findFirst({ where: { AND: [{ id: idParam(req.params) }, penaltyScope(req)] }, include });
    if (!row) throw notFound('Penalty');
    return row;
  };

  router.get('/', authorize('penalties.read'), async (req, res) => {
    const q = paginationSchema.extend({ status: z.enum(RequestStatus).optional(), employeeId: z.uuid().optional(), branchId: z.uuid().optional(), from: dateSchema.optional(), to: dateSchema.optional() }).parse(req.query);
    const where: Prisma.PenaltyWhereInput = {
      AND: [penaltyScope(req), { status: q.status, employeeId: q.employeeId, employee: { branchId: q.branchId }, date: { gte: q.from, lte: q.to } }],
    };
    const [rows, total] = await Promise.all([
      prisma.penalty.findMany({ where, include, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], ...toSkipTake(q) }),
      prisma.penalty.count({ where }),
    ]);
    res.json(paged(rows.map(present), total, q));
  });

  router.post('/', authorize('penalties.create'), async (req, res) => {
    const body = z.object({ employeeId: z.uuid(), penaltyTypeId: z.uuid(), date: dateSchema, reason: z.string().trim().min(3).max(1000), value: moneySchema.nullish() }).parse(req.body);
    const target = await findEmployee(req, body.employeeId);
    if (target.id === req.user.employeeId) throw forbidden('OWN_REQUEST', 'You cannot file a penalty for yourself');
    if (body.date > new Date()) throw badRequest('FUTURE_DATE', 'The date has not come yet');
    const type = await prisma.penaltyType.findUnique({ where: { id: body.penaltyTypeId } });
    if (!type?.isActive) throw badRequest('PENALTY_TYPE_UNAVAILABLE', 'This penalty type is not available');
    const value = body.value ?? Number(type.value);
    assertValue(type.method, value);
    const penalty = await prisma.$transaction(async (tx) => {
      const created = await tx.penalty.create({ data: { ...body, value, method: type.method, requestedById: req.user.id }, include });
      await audit(tx, req, { action: 'CREATE', entity: 'Penalty', entityId: created.id, after: created });
      return created;
    });
    await notify((await approversFor(target.branchId)).filter((id) => id !== req.user.id), 'PENALTY_REQUESTED', { penaltyId: penalty.id, employee: target.name, date: isoDate(body.date) });
    res.status(201).json({ data: present(penalty) });
  });

  const decide = async (req: Request, next: 'APPROVED' | 'REJECTED' | 'CANCELLED') => {
    const { note } = noteSchema.parse(req.body ?? {});
    if (req.scope === 'branch' && !(await getSettings()).branchManagerCanApprovePenalties) {
      throw forbidden('PENALTY_APPROVAL_DISABLED', 'Only HR can decide penalties');
    }
    const { before, after } = await prisma.$transaction(async (tx) => {
      const { id, employeeId } = await find(req);
      await lockEmployee(tx, employeeId);
      const row = await tx.penalty.findUnique({ where: { id }, include });
      // Unlike a leave request, a penalty is not the employee's to withdraw.
      if (row && row.employeeId === req.user.employeeId && req.scope === 'branch') throw forbidden('OWN_REQUEST', 'Someone else must decide this');
      assertDecision(req, row, next, 'Penalty');
      if (row.settledAt) throw conflict('PENALTY_SETTLED', 'This penalty has already been deducted from pay');
      const updated = await tx.penalty.update({ where: { id }, data: decision(req, next, note), include });
      await audit(tx, req, { action: next, entity: 'Penalty', entityId: id, before: row, after: updated });
      return { before: row, after: updated };
    });
    // The employee hears about a penalty when it takes effect, or when one in effect is withdrawn.
    if (next === 'APPROVED' || (next === 'CANCELLED' && before.status === 'APPROVED')) {
      await notify(await userOfEmployee(after.employeeId), `PENALTY_${next}`, { penaltyId: after.id, type: after.penaltyType.name, date: isoDate(after.date) });
    }
    return present(after);
  };
  router.post('/:id/approve', authorize('penalties.approve'), async (req, res) => void res.json({ data: await decide(req, 'APPROVED') }));
  router.post('/:id/reject', authorize('penalties.approve'), async (req, res) => void res.json({ data: await decide(req, 'REJECTED') }));
  router.post('/:id/cancel', authorize('penalties.approve'), async (req, res) => void res.json({ data: await decide(req, 'CANCELLED') }));

  router.post('/:id/attachment', authorize('penalties.create'), upload, async (req, res) => {
    const penalty = await find(req);
    if (penalty.status !== 'PENDING') throw conflict('ALREADY_DECIDED', 'This penalty has already been decided');
    const file = await storeFile(req.file);
    await prisma.$transaction(async (tx) => {
      await tx.penalty.update({ where: { id: penalty.id }, data: { attachmentName: file.fileName, attachmentStored: file.storedName } });
      await audit(tx, req, { action: 'ATTACH', entity: 'Penalty', entityId: penalty.id, after: { fileName: file.fileName } });
    });
    if (penalty.attachmentStored) await removeFile(penalty.attachmentStored);
    res.status(201).json({ data: { attachmentName: file.fileName } });
  });

  router.get('/:id/attachment', authorize('penalties.read'), async (req, res) => {
    const penalty = await find(req);
    if (!penalty.attachmentStored) throw notFound('Attachment');
    await sendFile(res, { fileName: penalty.attachmentName!, storedName: penalty.attachmentStored });
  });
  return router;
};

const advanceInclude = { employee, schedule: { orderBy: { month: 'asc' } } } satisfies Prisma.AdvanceInclude;

/** Advances are pay data, so they belong to HR alone. */
export const advanceRoutes = () => {
  const router = Router();
  router.use(authorize('payroll.manage'));

  router.get('/', async (req, res) => {
    const q = paginationSchema.extend({ status: z.enum(RequestStatus).optional(), employeeId: z.uuid().optional() }).parse(req.query);
    const where = { status: q.status, employeeId: q.employeeId };
    const [rows, total] = await Promise.all([
      prisma.advance.findMany({ where, include: advanceInclude, orderBy: { createdAt: 'desc' }, ...toSkipTake(q) }),
      prisma.advance.count({ where }),
    ]);
    res.json(paged(rows, total, q));
  });

  router.post('/', async (req, res) => {
    const body = z.object({ employeeId: z.uuid(), amount: moneySchema.positive(), installments: z.number().int().min(1).max(60), startMonth: monthSchema, reason: optionalText }).parse(req.body);
    await findEmployee(req, body.employeeId);
    if (body.amount * 100 < body.installments) throw badRequest('INSTALLMENT_TOO_SMALL', 'The amount is too small for this many installments');
    const advance = await prisma.$transaction(async (tx) => {
      const created = await tx.advance.create({ data: { ...body, requestedById: req.user.id }, include: advanceInclude });
      await audit(tx, req, { action: 'CREATE', entity: 'Advance', entityId: created.id, after: created });
      return created;
    });
    res.status(201).json({ data: advance });
  });

  const decide = (req: Request, next: 'APPROVED' | 'REJECTED' | 'CANCELLED') =>
    prisma.$transaction(async (tx) => {
      const id = idParam(req.params);
      const { note } = noteSchema.parse(req.body ?? {});
      const first = await tx.advance.findUnique({ where: { id } });
      if (first) await lockEmployee(tx, first.employeeId);
      const row = await tx.advance.findUnique({ where: { id }, include: advanceInclude });
      assertDecision(req, row, next, 'Advance');
      if (next === 'CANCELLED') {
        if (row.schedule.some((i) => i.paidAt)) throw conflict('ADVANCE_IN_REPAYMENT', 'Installments have already been deducted');
        await tx.advanceInstallment.deleteMany({ where: { advanceId: id } });
      }
      const schedule = next === 'APPROVED' ? { create: splitInstallments(Number(row.amount), row.installments, row.startMonth) } : undefined;
      const updated = await tx.advance.update({ where: { id }, data: { ...decision(req, next, note), schedule }, include: advanceInclude });
      await audit(tx, req, { action: next, entity: 'Advance', entityId: id, before: row, after: updated });
      return updated;
    });
  router.post('/:id/approve', async (req, res) => void res.json({ data: await decide(req, 'APPROVED') }));
  router.post('/:id/reject', async (req, res) => void res.json({ data: await decide(req, 'REJECTED') }));
  router.post('/:id/cancel', async (req, res) => void res.json({ data: await decide(req, 'CANCELLED') }));
  return router;
};
