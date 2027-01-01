import { defineStrings } from '../define';

export const payroll = defineStrings(
  {
    payroll: {
      title: 'المرتبات', newRun: 'دورة جديدة', month: 'الشهر', employees: 'عدد الموظفين', earnings: 'المستحقات', deductions: 'الخصومات', net: 'الصافي', process: 'احتساب', reprocess: 'إعادة الاحتساب', processed: 'تم احتساب الدورة', lock: 'اعتماد وقفل', locked: 'تم قفل الدورة',
      lockBody: 'بعد القفل لا يمكن تعديل هذا الشهر أو حضوره، وتظهر القسائم للموظفين. لا يمكن التراجع.', back: 'كل الدورات', payslips: 'قسائم المرتب', payslip: 'قسيمة المرتب', open: 'عرض القسيمة', print: 'طباعة', withoutSalary: 'موظفون بلا مرتب محدد، ولم تُحتسب لهم قسائم:', shortfall: 'خصومات تجاوزت المستحقات',
      salary: 'المرتب', base: 'المرتب الأساسي', setSalary: 'تحديد المرتب', effectiveMonth: 'يسري من شهر', history: 'سجل المرتب الأساسي', outsideBand: 'المرتب خارج نطاق الرتبة', components: 'البدلات والحوافز والاستقطاعات', componentType: 'النوع', amount: 'المبلغ', startMonth: 'أول شهر', endMonth: 'آخر شهر', endHint: 'اتركه فارغًا إذا كان مستمرًا', days: 'الأيام: {{count}}', minutes: 'الدقائق: {{count}}', item: 'البند',
    },
    enums: {
      payrollStatus: { DRAFT: 'مسودة', PROCESSED: 'محتسبة', LOCKED: 'مقفلة' },
      componentType: { ALLOWANCE: 'بدل', INCENTIVE: 'حافز', DEDUCTION: 'استقطاع ثابت' },
      payLine: { BASE: 'المرتب الأساسي', ALLOWANCE: 'بدل', INCENTIVE: 'حافز', OVERTIME: 'وقت إضافي', ABSENCE: 'غياب', UNPAID_LEAVE: 'إجازة بدون مرتب', LATENESS: 'تأخير وانصراف مبكر', PENALTY: 'جزاء', DEDUCTION: 'استقطاع', ADVANCE: 'قسط سلفة' },
    },
    notifications: { types: { PAYROLL_PROCESSED: 'اكتمل احتساب مرتبات {{month}} لعدد {{employees}} موظف', PAYSLIP_READY: 'قسيمة مرتب {{month}} جاهزة' } },
    errors: {
      MONTH_LOCKED: 'مرتبات هذا الشهر مقفلة', RUN_LOCKED: 'هذه الدورة مقفلة', MONTH_NOT_STARTED: 'هذا الشهر لم يبدأ بعد', RUN_NOT_PROCESSED: 'احتسب الدورة قبل قفلها', MONTH_NOT_OVER: 'هذا الشهر لم ينتهِ بعد', RUN_OUTDATED: 'تغيّرت البيانات بعد آخر احتساب. أعد الاحتساب وراجع الأرقام.', PENALTY_SETTLED: 'تم خصم هذا الجزاء من المرتب بالفعل',
    },
  },
  {
    payroll: {
      title: 'Payroll', newRun: 'New payroll', month: 'Month', employees: 'Employees', earnings: 'Earnings', deductions: 'Deductions', net: 'Net pay', process: 'Calculate', reprocess: 'Calculate again', processed: 'Payroll calculated', lock: 'Approve and lock', locked: 'Payroll locked',
      lockBody: 'After locking, this month and its attendance cannot change, and employees can see their payslips. This cannot be undone.', back: 'All payrolls', payslips: 'Payslips', payslip: 'Payslip', open: 'View payslip', print: 'Print', withoutSalary: 'These employees have no salary set, so no payslip was made:', shortfall: 'Deductions beyond earnings',
      salary: 'Salary', base: 'Base salary', setSalary: 'Set salary', effectiveMonth: 'Effective from', history: 'Base salary history', outsideBand: 'Outside the grade’s salary band', components: 'Allowances, incentives, and deductions', componentType: 'Type', amount: 'Amount', startMonth: 'First month', endMonth: 'Last month', endHint: 'Leave empty if it continues', days: 'days: {{count}}', minutes: 'minutes: {{count}}', item: 'Item',
    },
    enums: {
      payrollStatus: { DRAFT: 'Draft', PROCESSED: 'Calculated', LOCKED: 'Locked' },
      componentType: { ALLOWANCE: 'Allowance', INCENTIVE: 'Incentive', DEDUCTION: 'Fixed deduction' },
      payLine: { BASE: 'Base salary', ALLOWANCE: 'Allowance', INCENTIVE: 'Incentive', OVERTIME: 'Overtime', ABSENCE: 'Absence', UNPAID_LEAVE: 'Unpaid leave', LATENESS: 'Lateness and early departure', PENALTY: 'Penalty', DEDUCTION: 'Deduction', ADVANCE: 'Advance installment' },
    },
    notifications: { types: { PAYROLL_PROCESSED: 'Payroll for {{month}} was calculated for {{employees}} employees', PAYSLIP_READY: 'Your payslip for {{month}} is ready' } },
    errors: {
      MONTH_LOCKED: 'Payroll for this month is locked', RUN_LOCKED: 'This payroll is locked', MONTH_NOT_STARTED: 'This month has not started yet', RUN_NOT_PROCESSED: 'Calculate this payroll before locking it', MONTH_NOT_OVER: 'This month is not over yet', RUN_OUTDATED: 'Data changed since the last calculation. Calculate again and review.', PENALTY_SETTLED: 'This penalty has already been deducted from pay',
    },
  },
);
