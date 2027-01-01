import { Prisma } from '@prisma/client';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { MulterError } from 'multer';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
};

const normalize = (err: unknown): AppError | undefined => {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return new AppError(400, 'VALIDATION_ERROR', 'Invalid input', details);
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return new AppError(409, 'DUPLICATE', 'A record with these values already exists', err.meta?.target);
    if (err.code === 'P2003') return new AppError(409, 'REFERENCE_CONFLICT', 'The record is linked to other data, or refers to data that does not exist');
    if (err.code === 'P2025') return new AppError(404, 'NOT_FOUND', 'Record not found');
  }
  if (err instanceof MulterError) {
    return err.code === 'LIMIT_FILE_SIZE' ? new AppError(413, 'FILE_TOO_LARGE', 'The file is too large') : new AppError(400, 'BAD_REQUEST', err.message);
  }
  // body-parser errors carry an HTTP status
  const status = (err as { status?: unknown })?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) return new AppError(status, 'BAD_REQUEST', 'Malformed request');
  return undefined;
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const known = normalize(err);
  if (!known) logger.error({ err }, 'Unhandled error');
  const e = known ?? new AppError(500, 'INTERNAL', 'Unexpected server error');
  res.status(e.status).json({ error: { code: e.code, message: e.message, details: e.details } });
};
