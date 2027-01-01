import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll } from 'vitest';
import { urlFor, workerDb } from './db.js';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = urlFor(workerDb(process.env.VITEST_POOL_ID ?? '1'));
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-00';
process.env.UPLOAD_DIR = join(tmpdir(), 'hrms-test-uploads');
delete process.env.REDIS_URL;

const { prisma } = await import('../src/lib/prisma.js');

beforeAll(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
});

afterAll(() => prisma.$disconnect());
