import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';

/** Letters that people write for one another, and Arabic digits. Each has its plain form at the same place below. */
const WRITTEN = 'أإآٱةىیک٠١٢٣٤٥٦٧٨٩';
const PLAIN = 'ااااهييك0123456789';
/** Vowel marks and the stretching line, which change nothing. */
const MARKS = /[\u064B-\u0652\u0670\u0640]/g;

const plain = (s: string) => s.replace(MARKS, '').replace(/./gu, (c) => PLAIN[WRITTEN.indexOf(c)] ?? c);
const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&');

/** Ids of the employees in whom every word is found, in any order and whichever way the letters are written. */
export const searchEmployees = async (search: string): Promise<string[]> => {
  const words = plain(search).split(/\s+/).filter(Boolean).slice(0, 8);
  if (!words.length) return [];
  const text = Prisma.sql`translate(regexp_replace(concat_ws(' ', "name", "nameEn", "code", "nationalId", "phone"), '[\u064B-\u0652\u0670\u0640]', '', 'g'), ${WRITTEN}, ${PLAIN})`;
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Employee"
    WHERE ${Prisma.join(words.map((w) => Prisma.sql`(${text} ILIKE ${`%${escapeLike(w)}%`} OR "deviceUserId" = ${w})`), ' AND ')}`;
  return rows.map((r) => r.id);
};
