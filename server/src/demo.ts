/** Invented data for trying the system out. Every person, number, and event here is made up. */
import * as argon2 from '@node-rs/argon2';
import type { Employee, Prisma } from '@prisma/client';
import { config } from './config.js';
import { addDays, eachDay, isoDate, todayIn, weekday } from './lib/dates.js';
import { prisma } from './lib/prisma.js';
import { shiftInterval } from './modules/attendance/engine.js';
import { recomputeWhere } from './modules/attendance/service.js';
import { countWorkDays, useBalance } from './modules/leaves/service.js';
import { lockRun, monthEnd, processRun } from './modules/payroll/service.js';
import { splitInstallments } from './modules/penalties/service.js';

const FIRST = [['أحمد', 'Ahmed'], ['منى', 'Mona'], ['كريم', 'Karim'], ['سارة', 'Sara'], ['يوسف', 'Youssef'], ['نورا', 'Noura'], ['عمر', 'Omar'], ['هدى', 'Hoda'], ['طارق', 'Tarek'], ['ليلى', 'Laila']] as const;
const LAST = [['حسن', 'Hassan'], ['إبراهيم', 'Ibrahim'], ['عبد الرحمن', 'Abdelrahman'], ['سليمان', 'Soliman'], ['فؤاد', 'Fouad'], ['مصطفى', 'Mostafa'], ['الشريف', 'El-Sherif']] as const;

export const seedDemo = async (password: string, employeeCount = 36, days = 45) => {
  if (config.NODE_ENV === 'production') throw new Error('Demo data is never added in production');
  if (await prisma.employee.count()) throw new Error('This database already has employees, so demo data was not added');

  // The same numbers on every run.
  let state = 42;
  const random = () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  const between = (a: number, b: number) => a + Math.floor(random() * (b - a + 1));

  const today = todayIn(config.DEFAULT_TIMEZONE);
  const start = addDays(today, -days);
  const branches = await prisma.branch.createManyAndReturn({ data: [
    { code: 'CAI', name: 'القاهرة', nameEn: 'Cairo', offDays: [5, 6] }, { code: 'ALX', name: 'الإسكندرية', nameEn: 'Alexandria', offDays: [5, 6] }, { code: 'GIZ', name: 'الجيزة', nameEn: 'Giza', offDays: [5] },
  ] });
  const departments = await prisma.department.createManyAndReturn({ data: branches.flatMap((b) => [
    { branchId: b.id, name: 'المبيعات', nameEn: 'Sales' }, { branchId: b.id, name: 'خدمة العملاء', nameEn: 'Customer service' }, ...(b.code === 'CAI' ? [{ branchId: b.id, name: 'الحسابات', nameEn: 'Accounting' }] : []),
  ]) });
  const positions = await prisma.position.createManyAndReturn({ data: [{ name: 'مندوب مبيعات', nameEn: 'Sales representative' }, { name: 'موظف خدمة عملاء', nameEn: 'Service agent' }, { name: 'محاسب', nameEn: 'Accountant' }] });
  const grades = await prisma.grade.createManyAndReturn({ data: [{ name: 'أولى', nameEn: 'Junior', level: 1, minSalary: 6000, maxSalary: 12000 }, { name: 'ثانية', nameEn: 'Senior', level: 2, minSalary: 10000, maxSalary: 25000 }] });
  const [day, night] = await prisma.shift.createManyAndReturn({ data: [
    { name: 'صباحية', nameEn: 'Morning', startTime: '09:00', endTime: '17:00', graceMinutes: 10, breakMinutes: 30 }, { name: 'مسائية', nameEn: 'Night', startTime: '22:00', endTime: '06:00', graceMinutes: 10, breakMinutes: 30 },
  ] });

  const employees: (Employee & { night: boolean })[] = [];
  for (let i = 0; i < employeeCount; i++) {
    const branch = branches[i % 5 === 4 ? 2 : i % 5 > 2 ? 1 : 0]!;
    const department = pick(departments.filter((d) => d.branchId === branch.id));
    const first = FIRST[i % FIRST.length]!;
    const last = LAST[(i * 3) % LAST.length]!;
    const position = positions[department.nameEn === 'Sales' ? 0 : department.nameEn === 'Accounting' ? 2 : 1]!;
    const senior = random() > 0.65;
    const employee = await prisma.employee.create({ data: {
      code: `EMP-${String(i + 1).padStart(4, '0')}`, name: `${first[0]} ${last[0]}`, nameEn: `${first[1]} ${last[1]}`, nationalId: String(10000000000000 + i), hireDate: addDays(today, -between(200, 1500)),
      branchId: branch.id, departmentId: department.id, positionId: position.id, gradeId: grades[senior ? 1 : 0]!.id, deviceUserId: String(i + 1),
    } });
    const onNight = i % 9 === 8;
    employees.push({ ...employee, night: onNight });
    await prisma.scheduleAssignment.create({ data: { employeeId: employee.id, startDate: employee.hireDate, offDays: branch.offDays, steps: { create: [{ order: 0, days: 1, shiftId: (onNight ? night! : day!).id }] } } });
    await prisma.employeeSalary.create({ data: { employeeId: employee.id, baseSalary: senior ? between(22, 46) * 500 : between(13, 22) * 500, effectiveMonth: new Date('2024-01-01') } });
    const from = new Date('2024-01-01');
    await prisma.salaryComponent.createMany({ data: [
      { employeeId: employee.id, type: 'ALLOWANCE', name: 'بدل انتقال', nameEn: 'Transport', amount: 600, startMonth: from }, { employeeId: employee.id, type: 'DEDUCTION', name: 'تأمينات', nameEn: 'Insurance', amount: 450, startMonth: from },
    ] });
  }

  // Punches in the branch's wall clock. Everyone is in Egypt, so one conversion is enough.
  const devices = await prisma.device.createManyAndReturn({ data: branches.map((b, i) => ({ branchId: b.id, name: `ZK-${b.code}`, ip: `192.0.2.${10 + i}`, isOnline: i < 2, lastSeenAt: new Date(Date.now() - (i < 2 ? 0 : 26 * 3600_000)) })) });
  const now = Date.now();
  const punches: Prisma.AttendancePunchCreateManyInput[] = [];
  for (const e of employees) {
    const branch = branches.find((b) => b.id === e.branchId)!;
    for (const date of eachDay(start, today)) {
      if (branch.offDays.includes(weekday(date)) || random() < 0.05) continue;
      const shift = shiftInterval(date, e.night ? night! : day!, branch.timezone);
      const late = random() < 0.15 ? between(12, 70) : between(-20, 8);
      const stay = random() < 0.12 ? between(40, 120) : between(0, 15);
      for (const t of [shift.start.getTime() + late * 60_000, shift.end.getTime() + stay * 60_000]) {
        if (t <= now) punches.push({ employeeId: e.id, deviceId: devices.find((d) => d.branchId === e.branchId)!.id, deviceUserId: e.deviceUserId, timestamp: new Date(t), source: 'DEVICE' });
      }
    }
  }
  await prisma.attendancePunch.createMany({ data: punches });

  const passwordHash = await argon2.hash(password);
  const user = (email: string, name: string, role: Prisma.UserCreateManyInput['role'], extra = {}) => prisma.user.create({ data: { email, name, role, passwordHash, ...extra } });
  const hr = await user('hr@demo.local', 'سلمى كامل', 'HR_MANAGER');
  await user('branch@demo.local', 'هشام نبيل', 'BRANCH_MANAGER', { branchId: branches[0]!.id });
  await user('employee@demo.local', employees[0]!.name, 'EMPLOYEE', { employeeId: employees[0]!.id });

  const leaveTypes = await prisma.leaveType.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' } });
  const annual = leaveTypes.find((l) => l.isPaid) ?? (await prisma.leaveType.create({ data: { name: 'سنوية', nameEn: 'Annual', isPaid: true } }));
  const leave = async (e: Employee, from: number, length: number, status: 'APPROVED' | 'PENDING') => {
    const startDate = addDays(today, from), endDate = addDays(today, from + length - 1);
    const workDays = await countWorkDays(e.id, startDate, endDate);
    const created = await prisma.leaveRequest.create({ data: {
      employeeId: e.id, leaveTypeId: annual.id, startDate, endDate, days: workDays, status, reason: 'ظروف عائلية', requestedById: hr.id, ...(status === 'APPROVED' && { decidedById: hr.id, decidedAt: new Date() }),
    } });
    if (status === 'APPROVED') await useBalance(prisma, created, workDays);
  };
  await Promise.all([leave(employees[3]!, -1, 3, 'APPROVED'), leave(employees[12 % employees.length]!, -20, 2, 'APPROVED'), leave(employees[1]!, 7, 5, 'PENDING'), leave(employees[6]!, 10, 4, 'PENDING')]);

  const penaltyType = (await prisma.penaltyType.findFirst({ where: { method: 'DAYS' }, orderBy: { value: 'desc' } })) ?? (await prisma.penaltyType.create({ data: { name: 'خصم يوم', nameEn: 'One-day deduction', method: 'DAYS', value: 1 } }));
  const lastMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
  await prisma.penalty.createMany({ data: [0, 1, 2, 3].map((i) => ({
    employeeId: employees[(i * 4 + 2) % employees.length]!.id, penaltyTypeId: penaltyType.id, method: penaltyType.method, value: penaltyType.value, date: addDays(i < 2 ? lastMonth : addDays(today, -6), i + 3), reason: 'تكرار التأخير بعد التنبيه', requestedById: hr.id,
    status: i < 3 ? ('APPROVED' as const) : ('PENDING' as const), ...(i < 3 && { decidedById: hr.id, decidedAt: new Date() }),
  })) });
  await prisma.advance.create({ data: { employeeId: employees[5]!.id, amount: 3000, installments: 3, startMonth: lastMonth, status: 'APPROVED', requestedById: hr.id, decidedById: hr.id, decidedAt: new Date(), schedule: { create: splitInstallments(3000, 3, lastMonth) } } });

  await recomputeWhere({}, start, today);
  const run = await prisma.payrollRun.create({ data: { month: lastMonth } });
  await processRun(run.id);
  if (monthEnd(lastMonth) < today) await lockRun(run.id, hr.id);
  return { employees: employees.length, punches: punches.length, payrollMonth: isoDate(lastMonth).slice(0, 7) };
};
