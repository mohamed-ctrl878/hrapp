import type { Lang } from './types.js';

const ar = {
  company: 'إدارة الموارد البشرية', reports: 'التقارير', attached: 'التقارير المرفقة:', sentBy: 'أرسلها', total: 'الإجمالي', page: 'صفحة', of: 'من', printed: 'طُبع في', from: 'من', to: 'إلى', branch: 'الفرع', allBranches: 'كل الفروع', employee: 'الموظف', status: 'الحالة', month: 'الشهر', none: 'لا توجد بيانات في هذه الفترة',
  attendanceDay: 'تقرير الحضور اليومي', attendanceEmployee: 'ملخص الحضور حسب الموظف', attendanceBranch: 'ملخص الحضور حسب الفرع', lateness: 'تقرير التأخير', payroll: 'كشف المرتبات', penalties: 'تقرير الجزاءات', leaves: 'تقرير الإجازات', payslip: 'قسيمة المرتب',
  code: 'الكود', name: 'الاسم', department: 'القسم', position: 'الوظيفة', date: 'التاريخ', shift: 'الوردية', checkIn: 'الحضور', checkOut: 'الانصراف', worked: 'ساعات العمل', late: 'التأخير', early: 'انصراف مبكر', overtime: 'وقت إضافي',
  employees: 'الموظفون', presentDays: 'أيام الحضور', absentDays: 'أيام الغياب', leaveDays: 'أيام الإجازة', lateDays: 'أيام التأخير', rate: 'نسبة الحضور', longest: 'أطول تأخير',
  base: 'الأساسي', allowances: 'البدلات', incentives: 'الحوافز', absence: 'الغياب', lateness_: 'التأخير', penalties_: 'الجزاءات', fixed: 'الاستقطاعات', advances: 'السلف', earnings: 'المستحقات', deductions: 'الخصومات', net: 'الصافي', draft: 'لم يُعتمد بعد', item: 'البند', amount: 'المبلغ', shortfall: 'خصومات تجاوزت المستحقات',
  type: 'النوع', effect: 'الخصم', reason: 'السبب', days: 'الأيام', day: 'يوم', daysUnit: 'الأيام', minutesUnit: 'الدقائق', noEffect: 'بدون خصم',
  attendanceStatus: { PRESENT: 'حاضر', LATE: 'متأخر', EARLY_LEAVE: 'انصراف مبكر', ABSENT: 'غياب', LEAVE: 'إجازة', HOLIDAY: 'عطلة رسمية', DAY_OFF: 'عطلة أسبوعية' },
  requestStatus: { PENDING: 'معلق', APPROVED: 'معتمد', REJECTED: 'مرفوض', CANCELLED: 'ملغى' },
  payLine: { BASE: 'المرتب الأساسي', ALLOWANCE: 'بدل', INCENTIVE: 'حافز', OVERTIME: 'وقت إضافي', ABSENCE: 'غياب', UNPAID_LEAVE: 'إجازة بدون مرتب', LATENESS: 'تأخير وانصراف مبكر', PENALTY: 'جزاء', DEDUCTION: 'استقطاع', ADVANCE: 'قسط سلفة' },
};
type Labels = typeof ar;
const en: Labels = {
  company: 'Human Resources', reports: 'Reports', attached: 'Attached reports:', sentBy: 'Sent by', total: 'Total', page: 'Page', of: 'of', printed: 'Printed', from: 'From', to: 'to', branch: 'Branch', allBranches: 'All branches', employee: 'Employee', status: 'Status', month: 'Month', none: 'No data for this period',
  attendanceDay: 'Daily attendance', attendanceEmployee: 'Attendance summary by employee', attendanceBranch: 'Attendance summary by branch', lateness: 'Lateness report', payroll: 'Payroll sheet', penalties: 'Penalties report', leaves: 'Leave report', payslip: 'Payslip',
  code: 'Code', name: 'Name', department: 'Department', position: 'Position', date: 'Date', shift: 'Shift', checkIn: 'Check-in', checkOut: 'Check-out', worked: 'Hours worked', late: 'Late', early: 'Left early', overtime: 'Overtime',
  employees: 'Employees', presentDays: 'Days present', absentDays: 'Days absent', leaveDays: 'Days on leave', lateDays: 'Days late', rate: 'Attendance', longest: 'Longest',
  base: 'Base', allowances: 'Allowances', incentives: 'Incentives', absence: 'Absence', lateness_: 'Lateness', penalties_: 'Penalties', fixed: 'Fixed ded.', advances: 'Advances', earnings: 'Earnings', deductions: 'Deductions', net: 'Net pay', draft: 'Not approved yet', item: 'Item', amount: 'Amount', shortfall: 'Deductions beyond earnings',
  type: 'Type', effect: 'Deduction', reason: 'Reason', days: 'Days', day: 'days', daysUnit: 'days', minutesUnit: 'minutes', noEffect: 'None',
  attendanceStatus: { PRESENT: 'Present', LATE: 'Late', EARLY_LEAVE: 'Left early', ABSENT: 'Absent', LEAVE: 'On leave', HOLIDAY: 'Public holiday', DAY_OFF: 'Day off' },
  requestStatus: { PENDING: 'Pending', APPROVED: 'Approved', REJECTED: 'Rejected', CANCELLED: 'Cancelled' },
  payLine: { BASE: 'Base salary', ALLOWANCE: 'Allowance', INCENTIVE: 'Incentive', OVERTIME: 'Overtime', ABSENCE: 'Absence', UNPAID_LEAVE: 'Unpaid leave', LATENESS: 'Lateness and early departure', PENALTY: 'Penalty', DEDUCTION: 'Deduction', ADVANCE: 'Advance installment' },
};
export const labels = (lang: Lang): Labels => (lang === 'ar' ? ar : en);
export const nameIn = (lang: Lang) => (row?: { name: string; nameEn: string | null } | null) => (row ? (lang === 'en' && row.nameEn) || row.name : null);
