import { defineStrings } from '../define';

export const reports = defineStrings(
  {
    reports: {
      title: 'التقارير', attendance: 'الحضور', lateness: 'التأخير', payroll: 'المرتبات', penalties: 'الجزاءات', leaves: 'الإجازات', groupBy: 'التجميع', day: 'يومي', employee: 'حسب الموظف', branch: 'حسب الفرع', excel: 'Excel', pdf: 'PDF', print: 'طباعة', email: 'إرسال بالبريد', emailTitle: 'إرسال تقارير بالبريد', to: 'البريد الإلكتروني للمستلم', toHint: 'افصل بين العناوين بفاصلة. الحد الأقصى 10.', include: 'التقارير المرسلة', format: 'صيغة الملفات', note: 'رسالة (اختياري)', send: 'إرسال', sent: 'أُرسلت الرسالة. عدد التقارير: {{reports}}، عدد المستلمين: {{sent}}', statusHint: 'للجزاءات والإجازات', employeeHint: 'لا يسري على كشف المرتبات، فهو يضم كل الموظفين', payrollMonth: 'شهر المرتبات', preview: 'يظهر أول {{shown}} صف من {{total}}. الملف المصدَّر يحتوي على كل الصفوف.', rows: 'عدد الصفوف: {{total}}', total: 'الإجمالي', preparing: 'جارٍ تجهيز الملف…', choose: 'اختر الفترة لعرض التقرير',
    },
    errors: { MAIL_NOT_CONFIGURED: 'البريد غير مُعد بعد. يجب ضبط خادم البريد (SMTP) في إعدادات الخادم.', MAIL_AUTH: 'خادم البريد رفض اسم المستخدم أو كلمة المرور', MAIL_REJECTED: 'خادم البريد رفض بعض العناوين، ولم يصلها شيء', MAIL_FAILED: 'تعذّر إرسال الرسالة عبر خادم البريد', MAIL_TOO_LARGE: 'الملفات أكبر من أن تُرسل بالبريد. اختر فترة أقصر أو تقارير أقل.', REPORT_TOO_LARGE: 'البيانات كثيرة على تقرير واحد. اختر فترة أقصر أو فرعًا واحدًا.', PDF_TOO_LARGE: 'ملف PDF يتسع لـ 3000 صف. استخدم Excel أو اختر فترة أقصر.' },
  },
  {
    reports: {
      title: 'Reports', attendance: 'Attendance', lateness: 'Lateness', payroll: 'Payroll', penalties: 'Penalties', leaves: 'Leave', groupBy: 'Group by', day: 'Day', employee: 'Employee', branch: 'Branch', excel: 'Excel', pdf: 'PDF', print: 'Print', email: 'Send by email', emailTitle: 'Email reports', to: 'Recipient email', toHint: 'Separate addresses with commas. Up to 10.', include: 'Reports to send', format: 'File format', note: 'Message (optional)', send: 'Send', sent: 'Message sent. Reports: {{reports}}, recipients: {{sent}}', statusHint: 'For penalties and leave', employeeHint: 'Does not apply to the payroll sheet, which lists everyone', payrollMonth: 'Payroll month', preview: 'Showing the first {{shown}} of {{total}} rows. The exported file has all of them.', rows: 'Rows: {{total}}', total: 'Total', preparing: 'Preparing the file…', choose: 'Choose a period to see the report',
    },
    errors: { MAIL_NOT_CONFIGURED: 'Email is not set up yet. A mail server (SMTP) must be added to the server configuration.', MAIL_AUTH: 'The mail server refused the user name or password', MAIL_REJECTED: 'The mail server refused some addresses, which received nothing', MAIL_FAILED: 'The mail server could not send the message', MAIL_TOO_LARGE: 'The files are too large to email. Choose a shorter period or fewer reports.', REPORT_TOO_LARGE: 'That is too much data for one report. Choose a shorter period or one branch.', PDF_TOO_LARGE: 'A PDF holds up to 3,000 rows. Use Excel, or choose a shorter period.' },
  },
);
