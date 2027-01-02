import { EmployeeStatus } from '@prisma/client';
import { z } from 'zod';
import { paginationSchema } from '../../lib/http.js';
import { dateSchema, nameSchema, optionalText } from '../../lib/schemas.js';

export const employeeSchema = z.object({
  code: z.string().trim().min(1).max(30).nullish(),
  name: nameSchema,
  nameEn: optionalText,
  nationalId: z.string().trim().regex(/^[A-Za-z0-9]{6,20}$/, 'Use 6 to 20 letters or digits'),
  hireDate: dateSchema,
  /** Termination has its own endpoint, because it also closes the account. */
  status: z.enum(EmployeeStatus).exclude(['TERMINATED']).optional(),
  branchId: z.uuid(),
  departmentId: z.uuid().nullish(),
  positionId: z.uuid().nullish(),
  gradeId: z.uuid().nullish(),
  managerId: z.uuid().nullish(),
  phone: z.string().trim().regex(/^\+?[\d\s-]{6,20}$/, 'Use a phone number').nullish(),
  email: z.email().nullish(),
  address: optionalText,
  deviceUserId: z.string().trim().regex(/^\d{1,9}$/, 'Use digits only').nullish(),
});

export const employeeFilters = z.object({
  branchId: z.uuid().optional(),
  departmentId: z.uuid().optional(),
  positionId: z.uuid().optional(),
  status: z.enum(EmployeeStatus).optional(),
  search: z.string().trim().max(100).optional(),
});
export const employeeQuery = paginationSchema.extend({ ...employeeFilters.shape, papers: z.enum(['complete', 'missing']).optional() });
