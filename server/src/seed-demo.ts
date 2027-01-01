/** Fills an empty development database with invented data. Sign in as hr@demo.local, branch@demo.local, or employee@demo.local. */
import { seedDemo } from './demo.js';
import { prisma } from './lib/prisma.js';

const password = process.env.DEMO_PASSWORD;
if (!password || password.length < 10) throw new Error('Set DEMO_PASSWORD to at least 10 characters');
console.log('Added', await seedDemo(password));
await prisma.$disconnect();
