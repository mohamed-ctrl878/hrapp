import { IANAZone } from 'luxon';
import { z } from 'zod';

export const nameSchema = z.string().trim().min(2).max(120);
export const optionalText = z.string().trim().max(500).nullish();
/** Wall-clock time, 24-hour HH:mm. */
export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm');
/** 0 = Sunday … 6 = Saturday. */
export const offDaysSchema = z.array(z.number().int().min(0).max(6)).max(6).transform((d) => [...new Set(d)].sort());
export const timezoneSchema = z.string().refine((z) => IANAZone.isValidZone(z), 'Unknown time zone');
export const moneySchema = z.number().min(0).max(99_999_999).multipleOf(0.01);

/** A calendar date, YYYY-MM-DD, stored as UTC midnight. */
export const dateSchema = z.iso.date().transform((d) => new Date(`${d}T00:00:00.000Z`));

/** A payroll month, YYYY-MM, stored as its first day. */
export const monthSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM').transform((m) => new Date(`${m}-01T00:00:00.000Z`));
