import type { Request } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { authorize } from '../middleware/auth.js';
import { audit } from './audit.js';
import { notFound } from './errors.js';
import { idParam, paged, paginationSchema, toSkipTake } from './http.js';
import { type Db, prisma } from './prisma.js';
import type { Permission } from './rbac.js';

/** The part of a Prisma model delegate that simple resources need. */
interface Delegate {
  findMany(args: object): Promise<Row[]>;
  findFirst(args: object): Promise<Row | null>;
  count(args: object): Promise<number>;
  create(args: object): Promise<Row>;
  update(args: object): Promise<Row>;
  delete(args: object): Promise<Row>;
}
export type Row = { id: string } & Record<string, unknown>;

interface CrudOptions<S extends z.ZodRawShape, Q extends z.ZodRawShape> {
  entity: string;
  delegate: (db: Db) => unknown;
  /** Must not use `.default()`: updates are partial, and a default would overwrite stored values. */
  schema: z.ZodObject<S>;
  read: Permission;
  write: Permission;
  include?: object;
  orderBy?: object;
  search?: string[];
  query?: z.ZodObject<Q>;
  filter?: (query: z.infer<z.ZodObject<Q>>) => object;
  /** Limits rows to what this request may reach. Applies to reads and writes. */
  scope?: (req: Request) => object;
  /** Turns valid input into Prisma data, where nested records need it. */
  toData?: (input: Partial<z.infer<z.ZodObject<S>>>, before: Row | null) => object;
  /** Checks the full record: the stored values with the changes applied. */
  check?: (record: z.infer<z.ZodObject<S>>, req: Request, before?: Row) => void | Promise<void>;
  /** Runs after a committed write, with the stored values before and after. */
  after?: (before: Row | null, after: Row | null) => Promise<void>;
  present?: (row: Row, req: Request) => unknown;
}

/** Standard list / get / create / update / delete routes with scoping and audit entries. */
export const crudRoutes = <S extends z.ZodRawShape, Q extends z.ZodRawShape = Record<string, never>>(o: CrudOptions<S, Q>) => {
  const router = Router();
  const model = (db: Db) => o.delegate(db) as Delegate;
  const partial = o.schema.partial();
  const toData = (input: object, before: Row | null) => o.toData?.(input as Partial<z.infer<z.ZodObject<S>>>, before) ?? input;
  const present = (row: Row, req: Request) => o.present?.(row, req) ?? row;
  const find = async (req: Request) => {
    const row = await model(prisma).findFirst({ where: { AND: [{ id: idParam(req.params) }, o.scope?.(req) ?? {}] }, include: o.include });
    if (!row) throw notFound(o.entity);
    return row;
  };

  router.get('/', authorize(o.read), async (req, res) => {
    const page = paginationSchema.extend({ search: z.string().trim().optional() }).parse(req.query);
    const where = {
      AND: [
        o.scope?.(req) ?? {},
        o.query && o.filter ? o.filter(o.query.parse(req.query) as z.infer<z.ZodObject<Q>>) : {},
        page.search && o.search ? { OR: o.search.map((f) => ({ [f]: { contains: page.search, mode: 'insensitive' } })) } : {},
      ],
    };
    const [rows, total] = await Promise.all([
      model(prisma).findMany({ where, include: o.include, orderBy: o.orderBy ?? { name: 'asc' }, ...toSkipTake(page) }),
      model(prisma).count({ where }),
    ]);
    res.json(paged(rows.map((r) => present(r, req)), total, page));
  });

  router.get('/:id', authorize(o.read), async (req, res) => {
    res.json({ data: present(await find(req), req) });
  });

  router.post('/', authorize(o.write), async (req, res) => {
    const data = o.schema.parse(req.body);
    await o.check?.(data, req);
    const row = await prisma.$transaction(async (tx) => {
      const created = await model(tx).create({ data: toData(data, null), include: o.include });
      await audit(tx, req, { action: 'CREATE', entity: o.entity, entityId: created.id, after: created });
      return created;
    });
    await o.after?.(null, row);
    res.status(201).json({ data: present(row, req) });
  });

  router.put('/:id', authorize(o.write), async (req, res) => {
    const before = await find(req);
    const data = partial.parse(req.body);
    await o.check?.({ ...before, ...data } as z.infer<z.ZodObject<S>>, req, before);
    const row = await prisma.$transaction(async (tx) => {
      const updated = await model(tx).update({ where: { id: before.id }, data: toData(data, before), include: o.include });
      await audit(tx, req, { action: 'UPDATE', entity: o.entity, entityId: before.id, before, after: updated });
      return updated;
    });
    await o.after?.(before, row);
    res.json({ data: present(row, req) });
  });

  router.delete('/:id', authorize(o.write), async (req, res) => {
    const before = await find(req);
    await prisma.$transaction(async (tx) => {
      await model(tx).delete({ where: { id: before.id } });
      await audit(tx, req, { action: 'DELETE', entity: o.entity, entityId: before.id, before });
    });
    await o.after?.(before, null);
    res.status(204).end();
  });

  return router;
};
