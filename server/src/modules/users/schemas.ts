import { Role } from '@prisma/client';
import { z } from 'zod';

export const passwordSchema = z.string().min(10).max(128);

export const userBase = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  name: z.string().trim().min(2).max(120),
  role: z.enum(Role),
  language: z.enum(['ar', 'en']).default('ar'),
  isActive: z.boolean().default(true),
  branchId: z.uuid().nullish(),
  /** Links the account to an employee. A code, because system admins cannot browse employees. */
  employeeCode: z.string().trim().nullish(),
});

export const createUserSchema = userBase.extend({ password: passwordSchema });
export const updateUserSchema = userBase.partial().extend({
  // `.partial()` keeps defaults, which would reset these on every partial update
  language: z.enum(['ar', 'en']).optional(),
  isActive: z.boolean().optional(),
  password: passwordSchema.nullish(),
});
