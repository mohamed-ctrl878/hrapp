import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { crudRoutes } from '../../lib/crud.js';
import { prisma } from '../../lib/prisma.js';
import { nameSchema, optionalText } from '../../lib/schemas.js';
import { photoInclude, presentPhoto } from './photos.js';

export const documentTypeRoutes = () =>
  crudRoutes({
    entity: 'DocumentType',
    delegate: (db) => db.documentType,
    schema: z.object({ name: nameSchema, nameEn: optionalText, isRequired: z.boolean().optional(), isActive: z.boolean().optional() }),
    read: 'employees.read',
    write: 'documents.configure',
    orderBy: { createdAt: 'asc' },
  });

const requiredTypes = async () => (await prisma.documentType.findMany({ where: { isRequired: true, isActive: true }, select: { id: true } })).map((t) => t.id);

/** Employees with every required paper, or with at least one missing. */
export const papersWhere = async (state: 'complete' | 'missing' | undefined): Promise<Prisma.EmployeeWhereInput> => {
  if (!state) return {};
  const types = await requiredTypes();
  // Prisma ignores an empty OR here, which would match everybody.
  if (state === 'missing' && !types.length) return { id: { in: [] } };
  return state === 'complete'
    ? { AND: types.map((typeId) => ({ OR: [{ documents: { some: { typeId } } }, { exemptions: { some: { typeId } } }] })) }
    : { OR: types.map((typeId) => ({ documents: { none: { typeId } }, exemptions: { none: { typeId } } })) };
};

export const papersInclude = { documents: { select: { typeId: true } }, exemptions: { select: { typeId: true } }, ...photoInclude } satisfies Prisma.EmployeeInclude;
type WithPapers = { documents: { typeId: string }[]; exemptions: { typeId: string }[]; photo: Parameters<typeof presentPhoto>[0] };

/** Replaces the raw records with the state of each required paper, and the photo with what a screen needs. An uploaded paper counts even for someone exempt from it. */
export const withPapers = async <T extends WithPapers>(rows: T[]) => {
  const required = await requiredTypes();
  return rows.map(({ documents, exemptions, photo, ...employee }) => {
    const has = (list: { typeId: string }[], id: string) => list.some((x) => x.typeId === id);
    const uploaded = required.filter((id) => has(documents, id));
    const exempt = required.filter((id) => !uploaded.includes(id) && has(exemptions, id));
    return { ...employee, photo: presentPhoto(photo), papers: { uploaded, exempt, missing: required.filter((id) => !uploaded.includes(id) && !exempt.includes(id)) } };
  });
};
