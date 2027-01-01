/** Creates the first system admin from ADMIN_EMAIL and ADMIN_PASSWORD. Safe to run again. */
import * as argon2 from '@node-rs/argon2';
import { prisma } from './lib/prisma.js';
import { createUserSchema } from './modules/users/schemas.js';

const existing = await prisma.user.count({ where: { role: 'SYSTEM_ADMIN' } });
if (existing > 0) {
  console.log('A system admin already exists; nothing to do.');
} else {
  const { password, employeeCode: _, ...data } = createUserSchema.parse({
    email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD, name: 'System Admin', role: 'SYSTEM_ADMIN',
  });
  await prisma.user.create({ data: { ...data, passwordHash: await argon2.hash(password) } });
  console.log(`Created system admin ${data.email}`);
}
await prisma.$disconnect();
