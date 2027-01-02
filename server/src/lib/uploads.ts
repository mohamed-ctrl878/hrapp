import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import type { Response } from 'express';
import multer from 'multer';
import { config } from '../config.js';
import { badRequest } from './errors.js';

const dir = resolve(config.UPLOAD_DIR);

const SIGNATURES = [
  { mime: 'application/pdf', ext: '.pdf', bytes: [0x25, 0x50, 0x44, 0x46] },
  { mime: 'image/jpeg', ext: '.jpg', bytes: [0xff, 0xd8, 0xff] },
  { mime: 'image/png', ext: '.png', bytes: [0x89, 0x50, 0x4e, 0x47] },
];

/** Held in memory: files are small, and the content is checked before anything reaches the disk. */
export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024, files: 1 } }).single('file');

export interface StoredFile { fileName: string; mimeType: string; size: number; storedName: string }

/** Identifies the type from the content, not from what the client claims. */
export const storeBuffer = async (content: Buffer, original: string, accept?: string[]): Promise<StoredFile> => {
  const type = SIGNATURES.find((s) => s.bytes.every((b, i) => content[i] === b));
  if (!type || (accept && !accept.includes(type.mime))) throw badRequest('FILE_TYPE', accept ? 'Only JPEG and PNG pictures are accepted' : 'Only PDF, JPEG, and PNG files are accepted');
  const storedName = `${randomUUID()}${type.ext}`;
  await mkdir(dir, { recursive: true });
  await writeFile(resolve(dir, storedName), content);
  const fileName = `${original.slice(0, original.length - extname(original).length).slice(0, 120) || 'file'}${type.ext}`;
  return { fileName, mimeType: type.mime, size: content.length, storedName };
};

export const storeFile = async (file: Express.Multer.File | undefined, accept?: string[]): Promise<StoredFile> => {
  if (!file) throw badRequest('FILE_REQUIRED', 'Choose a file');
  // multer reads names as latin1, which garbles Arabic
  return storeBuffer(file.buffer, Buffer.from(file.originalname, 'latin1').toString('utf8'), accept);
};

export const removeFile = (storedName: string) => rm(resolve(dir, storedName), { force: true });

export const sendFile = (res: Response, file: Pick<StoredFile, 'fileName' | 'storedName'>) =>
  new Promise<void>((done, fail) => res.download(resolve(dir, file.storedName), file.fileName, (e) => (e ? fail(e) : done())));
