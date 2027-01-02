import type { Prisma } from '@prisma/client';
import { type Request, Router } from 'express';
import { z } from 'zod';
import { audit } from '../../lib/audit.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { idParam, paged, toSkipTake } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { dateSchema } from '../../lib/schemas.js';
import { assertBranch, employeeScope, findEmployee } from '../../lib/scope.js';
import { removeFile, sendFile, storeFile, upload } from '../../lib/uploads.js';
import { authorize } from '../../middleware/auth.js';
import { attachUnmatched } from '../devices/service.js';
import { papersInclude, papersWhere, withPapers } from './papers.js';
import { dropPhotoOfOldNumber, photoName, resetPhoto, setManualPhoto } from './photos.js';
import { employeeQuery, employeeSchema } from './schemas.js';
import { checkLinks, createEmployee, employeeInclude, headcount } from './service.js';

export const employeeRoutes = () => {
  const router = Router();

  router.get('/', authorize('employees.read'), async (req, res) => {
    const q = employeeQuery.parse(req.query);
    const where: Prisma.EmployeeWhereInput = {
      AND: [
        employeeScope(req),
        { branchId: q.branchId, departmentId: q.departmentId, positionId: q.positionId, status: q.status ?? { not: 'TERMINATED' } },
        q.search
          ? { OR: (['name', 'nameEn', 'code', 'nationalId', 'phone'] as const).map((f) => ({ [f]: { contains: q.search, mode: 'insensitive' } })) }
          : {},
        await papersWhere(q.papers),
      ],
    };
    const [rows, total] = await Promise.all([
      prisma.employee.findMany({ where, include: { ...employeeInclude, ...papersInclude }, orderBy: { name: 'asc' }, ...toSkipTake(q) }),
      prisma.employee.count({ where }),
    ]);
    res.json(paged(await withPapers(rows), total, q));
  });

  router.get('/count', authorize('employees.read'), async (req, res) => {
    res.json({ data: await headcount(employeeScope(req)) });
  });

  router.get('/:id', authorize('employees.read'), async (req, res) => {
    const { id } = await findEmployee(req, idParam(req.params));
    const employee = await prisma.employee.findUniqueOrThrow({ where: { id }, include: { ...employeeInclude, ...papersInclude } });
    res.json({ data: (await withPapers([employee]))[0] });
  });

  router.post('/', authorize('employees.write'), async (req, res) => {
    const data = employeeSchema.parse(req.body);
    assertBranch(req, data.branchId);
    await checkLinks(data);
    const employee = await prisma.$transaction(async (tx) => {
      const created = await createEmployee(tx, data);
      await audit(tx, req, { action: 'CREATE', entity: 'Employee', entityId: created.id, after: created });
      return created;
    });
    await attachUnmatched(employee);
    res.status(201).json({ data: employee });
  });

  router.put('/:id', authorize('employees.write'), async (req, res) => {
    const before = await findEmployee(req, idParam(req.params));
    const { code, ...rest } = employeeSchema.partial().parse(req.body);
    if (rest.branchId) assertBranch(req, rest.branchId);
    await checkLinks({ ...before, ...rest });
    // Setting any other status on a terminated employee rehires them.
    const data = { ...rest, ...(code && { code }), ...(rest.status && { terminationDate: null }) };
    let oldPhoto: string | null = null;
    const employee = await prisma.$transaction(async (tx) => {
      const updated = await tx.employee.update({ where: { id: before.id }, data, include: employeeInclude });
      await audit(tx, req, { action: 'UPDATE', entity: 'Employee', entityId: before.id, before, after: updated });
      oldPhoto = await dropPhotoOfOldNumber(tx, before, updated);
      return updated;
    });
    if (oldPhoto) await removeFile(oldPhoto);
    await attachUnmatched(employee);
    res.json({ data: employee });
  });

  /** Ends service. The record stays, so attendance and pay history remain complete. */
  router.delete('/:id', authorize('employees.write'), async (req, res) => {
    const before = await findEmployee(req, idParam(req.params));
    if (before.status === 'TERMINATED') throw conflict('ALREADY_TERMINATED', 'This employee has already left');
    const { date } = z.object({ date: dateSchema.optional() }).parse(req.body ?? {});
    const terminationDate = date ?? new Date(new Date().toISOString().slice(0, 10));
    if (terminationDate < before.hireDate) throw badRequest('TERMINATION_BEFORE_HIRE', 'The end date is before the hire date');
    await prisma.$transaction(async (tx) => {
      // The device number is freed for the next hire.
      const after = await tx.employee.update({ where: { id: before.id }, data: { status: 'TERMINATED', terminationDate, deviceUserId: null } });
      await tx.user.updateMany({ where: { employeeId: before.id }, data: { isActive: false } });
      await audit(tx, req, { action: 'TERMINATE', entity: 'Employee', entityId: before.id, before, after });
    });
    res.status(204).end();
  });

  const PICTURES = ['image/jpeg', 'image/png'];
  const photoChange = async (req: Request, action: string, change: (tx: Prisma.TransactionClient, id: string) => Promise<string | null>) => {
    const { id } = await findEmployee(req, idParam(req.params));
    const old = await prisma.$transaction(async (tx) => {
      const replaced = await change(tx, id);
      await audit(tx, req, { action, entity: 'EmployeePhoto', entityId: id });
      return replaced;
    });
    if (old) await removeFile(old);
  };

  router.get('/:id/photo', authorize('employees.read'), async (req, res) => {
    const employee = await findEmployee(req, idParam(req.params));
    const photo = await prisma.employeePhoto.findUnique({ where: { employeeId: employee.id } });
    if (!photo?.storedName) throw notFound('Photo');
    res.set('Cache-Control', 'private, no-cache');
    await sendFile(res, { fileName: photoName(employee, photo.storedName), storedName: photo.storedName });
  });

  router.post('/:id/photo', authorize('employees.write'), upload, async (req, res) => {
    await findEmployee(req, idParam(req.params));
    const file = await storeFile(req.file, PICTURES);
    await photoChange(req, 'UPLOAD', (tx, id) => setManualPhoto(tx, id, { ...file, content: req.file!.buffer })).catch(async (e) => {
      await removeFile(file.storedName);
      throw e;
    });
    res.status(204).end();
  });

  router.delete('/:id/photo', authorize('employees.write'), async (req, res) => {
    await photoChange(req, 'DELETE', (tx, id) => setManualPhoto(tx, id, null));
    res.status(204).end();
  });

  /** Goes back to the picture on the fingerprint device, which arrives with the next reading. */
  router.post('/:id/photo/from-device', authorize('employees.write'), async (req, res) => {
    await photoChange(req, 'RESET', resetPhoto);
    res.status(202).json({ data: { requested: true } });
  });

  const documentSelect = { id: true, type: { select: { id: true, name: true, nameEn: true } }, fileName: true, mimeType: true, size: true, createdAt: true } as const;
  const findDocument = async (employeeId: string, id: string) => {
    const doc = await prisma.employeeDocument.findFirst({ where: { id, employeeId } });
    if (!doc) throw notFound('Document');
    return doc;
  };

  router.get('/:id/documents', authorize('employees.read'), async (req, res) => {
    const { id } = await findEmployee(req, idParam(req.params));
    res.json({ data: await prisma.employeeDocument.findMany({ where: { employeeId: id }, select: documentSelect, orderBy: { createdAt: 'desc' } }) });
  });

  router.post('/:id/documents', authorize('employees.write'), upload, async (req, res) => {
    const { id } = await findEmployee(req, idParam(req.params));
    const { typeId } = z.object({ typeId: z.uuid() }).parse(req.body);
    const type = await prisma.documentType.findUnique({ where: { id: typeId } });
    if (!type?.isActive) throw badRequest('DOCUMENT_TYPE_UNAVAILABLE', 'This document type is not available');
    const stored = await storeFile(req.file);
    const doc = await prisma.$transaction(async (tx) => {
      const created = await tx.employeeDocument.create({ data: { employeeId: id, typeId, ...stored }, select: documentSelect });
      await audit(tx, req, { action: 'UPLOAD', entity: 'EmployeeDocument', entityId: created.id, after: created });
      return created;
    });
    res.status(201).json({ data: doc });
  });

  router.get('/:id/documents/:documentId', authorize('employees.read'), async (req, res) => {
    const { id } = await findEmployee(req, idParam(req.params));
    await sendFile(res, await findDocument(id, idParam(req.params, 'documentId')));
  });

  router.delete('/:id/documents/:documentId', authorize('employees.write'), async (req, res) => {
    const { id } = await findEmployee(req, idParam(req.params));
    const doc = await findDocument(id, idParam(req.params, 'documentId'));
    await prisma.$transaction(async (tx) => {
      await tx.employeeDocument.delete({ where: { id: doc.id } });
      await audit(tx, req, { action: 'DELETE', entity: 'EmployeeDocument', entityId: doc.id, before: doc });
    });
    await removeFile(doc.storedName);
    res.status(204).end();
  });

  /** Marks a required paper as not needed from this employee, or needed again. */
  router.put('/:id/document-exemptions/:typeId', authorize('employees.write'), async (req, res) => {
    const { id } = await findEmployee(req, idParam(req.params));
    const typeId = idParam(req.params, 'typeId');
    const { exempt } = z.object({ exempt: z.boolean() }).parse(req.body);
    const key = { employeeId: id, typeId };
    await prisma.$transaction(async (tx) => {
      const { count } = exempt ? await tx.documentExemption.createMany({ data: [key], skipDuplicates: true }) : await tx.documentExemption.deleteMany({ where: key });
      if (count) await audit(tx, req, { action: exempt ? 'CREATE' : 'DELETE', entity: 'DocumentExemption', entityId: id, [exempt ? 'after' : 'before']: key });
    });
    res.status(204).end();
  });

  return router;
};
