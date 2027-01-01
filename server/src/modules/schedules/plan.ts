import type { Branch, Employee, Holiday, Prisma, Shift } from '@prisma/client';
import { daysBetween, weekday } from '../../lib/dates.js';
import { prisma } from '../../lib/prisma.js';

export interface PlannedShift {
  /** Null when the branch's default hours apply. */
  id: string | null;
  name: string | null;
  nameEn: string | null;
  startTime: string;
  endTime: string;
  graceMinutes: number;
  breakMinutes: number;
}
export type DayPlan = { type: 'WORK'; shift: PlannedShift } | { type: 'OFF' } | { type: 'HOLIDAY'; holiday: Pick<Holiday, 'name' | 'nameEn'> };

export type AssignmentWithSteps = Prisma.ScheduleAssignmentGetPayload<{ include: { steps: { include: { shift: true } } } }>;
export type PlannedEmployee = Pick<Employee, 'id' | 'branchId' | 'departmentId'> & { branch: Pick<Branch, 'workStart' | 'workEnd' | 'offDays'> };

const toPlanned = (s: Shift): PlannedShift => ({
  id: s.id, name: s.name, nameEn: s.nameEn, startTime: s.startTime, endTime: s.endTime, graceMinutes: s.graceMinutes, breakMinutes: s.breakMinutes,
});

/** The step that covers a date, counting the cycle from the assignment's start. */
export const stepOn = <T extends { order: number; days: number }>(steps: T[], start: Date, date: Date): T | undefined => {
  const ordered = [...steps].sort((a, b) => a.order - b.order);
  const cycle = ordered.reduce((n, s) => n + s.days, 0);
  let position = daysBetween(start, date) % cycle;
  return ordered.find((s) => (position -= s.days) < 0);
};

/** What one employee should do on one date. Pure, so every rule can be tested without a database. */
export const planDay = (employee: PlannedEmployee, date: Date, assignments: AssignmentWithSteps[], holidays: Holiday[]): DayPlan => {
  const holiday = holidays.find((h) => (!h.branchId || h.branchId === employee.branchId) && h.startDate <= date && date <= h.endDate);
  if (holiday) return { type: 'HOLIDAY', holiday: { name: holiday.name, nameEn: holiday.nameEn } };

  const covering = assignments
    .filter((a) => a.startDate <= date && (!a.endDate || date <= a.endDate))
    .sort((a, b) => b.startDate.getTime() - a.startDate.getTime() || b.createdAt.getTime() - a.createdAt.getTime());
  const assignment =
    covering.find((a) => a.employeeId === employee.id) ?? covering.find((a) => a.departmentId !== null && a.departmentId === employee.departmentId);

  if (!assignment) {
    const { workStart, workEnd, offDays } = employee.branch;
    if (offDays.includes(weekday(date))) return { type: 'OFF' };
    return { type: 'WORK', shift: { id: null, name: null, nameEn: null, startTime: workStart, endTime: workEnd, graceMinutes: 0, breakMinutes: 0 } };
  }
  if (assignment.offDays.includes(weekday(date))) return { type: 'OFF' };
  const shift = stepOn(assignment.steps, assignment.startDate, date)?.shift;
  return shift ? { type: 'WORK', shift: toPlanned(shift) } : { type: 'OFF' };
};

/** Loads everything needed to plan a set of employees over a range, in two queries. */
export const loadPlanner = async (employees: PlannedEmployee[], from: Date, to: Date) => {
  const departments = [...new Set(employees.flatMap((e) => e.departmentId ?? []))];
  const [assignments, holidays] = await Promise.all([
    prisma.scheduleAssignment.findMany({
      where: {
        startDate: { lte: to },
        AND: [
          { OR: [{ endDate: null }, { endDate: { gte: from } }] },
          { OR: [{ employeeId: { in: employees.map((e) => e.id) } }, { departmentId: { in: departments } }] },
        ],
      },
      include: { steps: { include: { shift: true } } },
    }),
    prisma.holiday.findMany({ where: { startDate: { lte: to }, endDate: { gte: from } } }),
  ]);
  const byTarget = new Map<string, AssignmentWithSteps[]>();
  for (const a of assignments) {
    const key = (a.employeeId ?? a.departmentId)!;
    byTarget.set(key, [...(byTarget.get(key) ?? []), a]);
  }
  const of = (key: string | null) => (key && byTarget.get(key)) || [];
  return (employee: PlannedEmployee, date: Date) => planDay(employee, date, [...of(employee.id), ...of(employee.departmentId)], holidays);
};
