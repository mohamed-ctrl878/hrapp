import { z } from 'zod';

export const idSchema = z.uuid();

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const toSkipTake = (p: { page: number; pageSize: number }) => ({ skip: (p.page - 1) * p.pageSize, take: p.pageSize });

export const paged = <T>(data: T[], total: number, p: { page: number; pageSize: number }) => ({
  data,
  meta: { total, page: p.page, pageSize: p.pageSize, pages: Math.max(1, Math.ceil(total / p.pageSize)) },
});

/** Reads a path parameter and checks that it is a UUID. */
export const idParam = (params: Record<string, string | string[] | undefined>, name = 'id'): string => idSchema.parse(params[name]);
