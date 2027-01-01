import type { Employee, Prisma } from '@prisma/client';
import { badRequest } from '../../lib/errors.js';
import { type Db, prisma } from '../../lib/prisma.js';

const named = { select: { id: true, name: true, nameEn: true } } as const;
export const employeeInclude = { branch: named, department: named, position: named, grade: named, manager: named } satisfies Prisma.EmployeeInclude;

/** Checks links that foreign keys cannot: a department of the same branch, and no management loops. */
export const checkLinks = async (e: Pick<Employee, 'branchId'> & { id?: string; departmentId?: string | null; managerId?: string | null }) => {
  if (e.departmentId) {
    const department = await prisma.department.findUnique({ where: { id: e.departmentId } });
    if (department?.branchId !== e.branchId) throw badRequest('DEPARTMENT_MISMATCH', 'The department belongs to another branch');
  }
  let next = e.managerId;
  for (const seen = new Set<string>(); next && !seen.has(next); ) {
    if (next === e.id) throw badRequest('MANAGER_LOOP', 'An employee cannot report to themselves, directly or through others');
    seen.add(next);
    const manager: { managerId: string | null } | null = await prisma.employee.findUnique({ where: { id: next }, select: { managerId: true } });
    if (!manager) throw badRequest('MANAGER_UNKNOWN', 'The manager does not exist');
    next = manager.managerId;
  }
};

export const createEmployee = async (db: Db, data: Omit<Prisma.EmployeeUncheckedCreateInput, 'code'> & { code?: string | null }) => {
  // The generated code needs the sequence number, which exists only after the insert.
  const created = await db.employee.create({ data: { ...data, code: data.code ?? `tmp-${crypto.randomUUID()}` }, include: employeeInclude });
  if (data.code) return created;
  return db.employee.update({ where: { id: created.id }, data: { code: `EMP-${String(created.seq).padStart(4, '0')}` }, include: employeeInclude });
};

export const headcount = async (where: Prisma.EmployeeWhereInput) => {
  const active: Prisma.EmployeeWhereInput = { AND: [where, { status: { not: 'TERMINATED' } }] };
  const [total, byBranch, byDepartment, byPosition, byStatus, branches, departments, positions] = await Promise.all([
    prisma.employee.count({ where: active }),
    prisma.employee.groupBy({ by: ['branchId'], where: active, _count: true }),
    prisma.employee.groupBy({ by: ['departmentId'], where: active, _count: true }),
    prisma.employee.groupBy({ by: ['positionId'], where: active, _count: true }),
    prisma.employee.groupBy({ by: ['status'], where, _count: true }),
    prisma.branch.findMany(named),
    prisma.department.findMany({ select: { ...named.select, branch: named } }),
    prisma.position.findMany(named),
  ]);
  const label = <T extends { id: string }>(rows: T[], id: string | null) => rows.find((r) => r.id === id) ?? null;
  const sort = <T extends { count: number }>(rows: T[]) => rows.sort((a, b) => b.count - a.count);
  return {
    total,
    byBranch: sort(byBranch.map((g) => ({ branch: label(branches, g.branchId), count: g._count }))),
    byDepartment: sort(byDepartment.map((g) => ({ department: label(departments, g.departmentId), count: g._count }))),
    byPosition: sort(byPosition.map((g) => ({ position: label(positions, g.positionId), count: g._count }))),
    byStatus: Object.fromEntries(byStatus.map((g) => [g.status, g._count])),
  };
};
