import type { Employee, Prisma } from '@prisma/client';
import type { Request } from 'express';
import { badRequest, forbidden, notFound } from './errors.js';
import { prisma } from './prisma.js';

/** The employees this request may reach, from the scope that `authorize` resolved. */
export const employeeScope = (req: Pick<Request, 'scope' | 'user'>): Prisma.EmployeeWhereInput => {
  if (req.scope === 'all') return {};
  if (req.scope === 'branch') return { branchId: req.user.branchId! };
  return { id: req.user.employeeId! };
};

/** Out-of-scope employees answer 404, so their existence is not revealed. */
export const findEmployee = async (req: Pick<Request, 'scope' | 'user'>, id: string): Promise<Employee> => {
  const employee = await prisma.employee.findFirst({ where: { AND: [{ id }, employeeScope(req)] } });
  if (!employee) throw notFound('Employee');
  return employee;
};

export const assertBranch = (req: Pick<Request, 'scope' | 'user'>, branchId: string) => {
  if (req.scope !== 'all' && req.user.branchId !== branchId) throw forbidden('OTHER_BRANCH', 'This record belongs to another branch');
};

/** For records that cover a branch or one of its departments. */
export const assertDepartment = async (r: { branchId?: string | null; departmentId?: string | null }) => {
  if (!r.departmentId) return;
  const department = await prisma.department.findUnique({ where: { id: r.departmentId } });
  if (!department || department.branchId !== r.branchId) throw badRequest('DEPARTMENT_MISMATCH', 'The department belongs to another branch');
};
