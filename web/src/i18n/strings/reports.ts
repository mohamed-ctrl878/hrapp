import { defineStrings } from '../define';

export const reports = defineStrings(
  {
    reports: {
      title: 'التقارير', attendance: 'الحضور', lateness: 'التأخير', payroll: 'المرتبات', penalties: 'الجزاءات', leaves: 'الإجازات', groupBy: 'التجميع', day: 'يومي', employee: 'حسب الموظف', branch: 'حسب الفرع', excel: 'Excel', pdf: 'PDF', print: 'طباعة', preview: 'يظهر أول {{shown}} صف من {{total}}. الملف المصدَّر يحتوي على كل الصفوف.', rows: 'عدد الصفوف: {{total}}', total: 'الإجمالي', preparing: 'جارٍ تجهيز الملف…', choose: 'اختر الفترة لعرض التقرير',
    },
    errors: { REPORT_TOO_LARGE: 'البيانات كثيرة على تقرير واحد. اختر فترة أقصر أو فرعًا واحدًا.', PDF_TOO_LARGE: 'ملف PDF يتسع لـ 3000 صف. استخدم Excel أو اختر فترة أقصر.' },
  },
  {
    reports: {
      title: 'Reports', attendance: 'Attendance', lateness: 'Lateness', payroll: 'Payroll', penalties: 'Penalties', leaves: 'Leave', groupBy: 'Group by', day: 'Day', employee: 'Employee', branch: 'Branch', excel: 'Excel', pdf: 'PDF', print: 'Print', preview: 'Showing the first {{shown}} of {{total}} rows. The exported file has all of them.', rows: 'Rows: {{total}}', total: 'Total', preparing: 'Preparing the file…', choose: 'Choose a period to see the report',
    },
    errors: { REPORT_TOO_LARGE: 'That is too much data for one report. Choose a shorter period or one branch.', PDF_TOO_LARGE: 'A PDF holds up to 3,000 rows. Use Excel, or choose a shorter period.' },
  },
);
