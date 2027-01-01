import { execSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { BASE_URL, MAX_WORKERS, TEMPLATE, urlFor, workerDb } from './db.js';

/** Migrates one template database, then clones it once per worker. */
export default async function setup() {
  const admin = new PrismaClient({ datasourceUrl: BASE_URL });
  const recreate = async (name: string, template?: string) => {
    await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"${template ? ` TEMPLATE "${template}"` : ''}`);
  };
  await recreate(TEMPLATE);
  execSync('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: urlFor(TEMPLATE) }, stdio: 'pipe' });
  for (let i = 1; i <= MAX_WORKERS; i++) await recreate(workerDb(i), TEMPLATE);
  await admin.$disconnect();
}
