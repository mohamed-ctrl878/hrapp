import { defineStrings } from '../define';

export const core = defineStrings(
  {
    app: { name: 'نظام الموارد البشرية', switchLanguage: 'English', menu: 'القائمة', signOut: 'تسجيل الخروج', welcome: 'مرحبًا', noAccess: 'لا توجد صفحات متاحة لحسابك. راجع أدمن النظام.' },
    common: {
      add: 'إضافة', edit: 'تعديل', delete: 'حذف', save: 'حفظ', cancel: 'إلغاء', close: 'إغلاق', search: 'بحث', all: 'الكل', choose: 'اختر…',
      yes: 'نعم', no: 'لا', actions: 'إجراءات', empty: 'لا توجد بيانات بعد', loading: 'جارٍ التحميل…', retry: 'إعادة المحاولة', saved: 'تم الحفظ', deleted: 'تم الحذف', done: 'تم',
      confirmDelete: 'تأكيد الحذف', confirmDeleteBody: 'سيتم حذف «{{name}}». هل تريد المتابعة؟', pageOf: 'صفحة {{page}} من {{pages}}', total: 'الإجمالي: {{total}}', next: 'التالي', previous: 'السابق',
      name: 'الاسم', status: 'الحالة', date: 'التاريخ', from: 'من', to: 'إلى', reason: 'السبب', approve: 'اعتماد', reject: 'رفض', active: 'نشط', inactive: 'موقوف', notes: 'ملاحظات',
    },
    auth: { title: 'تسجيل الدخول', email: 'البريد الإلكتروني', password: 'كلمة المرور', submit: 'دخول', tagline: 'الحضور والمرتبات والإجازات لكل فروعك في مكان واحد.' },
    account: { title: 'حسابي', current: 'كلمة المرور الحالية', next: 'كلمة المرور الجديدة', hint: '10 أحرف على الأقل', change: 'تغيير كلمة المرور', changed: 'تم تغيير كلمة المرور' },
    users: { title: 'المستخدمون والأدوار', add: 'مستخدم جديد', role: 'الدور', lastLogin: 'آخر دخول', language: 'اللغة', never: 'لم يدخل بعد', passwordEdit: 'كلمة مرور جديدة (اتركها فارغة للإبقاء على الحالية)' },
    audit: { title: 'سجل التدقيق', when: 'الوقت', who: 'المستخدم', action: 'العملية', entity: 'السجل', before: 'قبل', after: 'بعد', details: 'التفاصيل', redacted: 'القيم مخفية: بيانات مالية' },
    settings: {
      title: 'إعدادات النظام', branchManagerCanApprovePenalties: 'مدير الفرع يستطيع اعتماد الجزاءات', payrollDaysPerMonth: 'أيام الشهر لحساب أجر اليوم', workHoursPerDay: 'ساعات العمل في اليوم',
      overtimeRate: 'معامل الوقت الإضافي', absenceDeductionDays: 'أيام الخصم عن كل يوم غياب',
    },
    enums: {
      role: { HR_MANAGER: 'مدير الموارد البشرية', BRANCH_MANAGER: 'مدير فرع', EMPLOYEE: 'موظف', SYSTEM_ADMIN: 'أدمن النظام' },
      language: { ar: 'العربية', en: 'English' },
    },
    errors: {
      UNKNOWN: 'حدث خطأ غير متوقع. حاول مرة أخرى.', NETWORK: 'تعذّر الاتصال بالخادم', VALIDATION_ERROR: 'راجع البيانات المدخلة', BAD_CREDENTIALS: 'البريد الإلكتروني أو كلمة المرور غير صحيحة', TOO_MANY_ATTEMPTS: 'محاولات كثيرة. حاول لاحقًا.',
      UNAUTHORIZED: 'انتهت الجلسة. سجّل الدخول مرة أخرى.', FORBIDDEN: 'ليس لديك صلاحية لهذا الإجراء', NOT_FOUND: 'السجل غير موجود', DUPLICATE: 'يوجد سجل بنفس البيانات', REFERENCE_CONFLICT: 'السجل مرتبط ببيانات أخرى',
      WRONG_PASSWORD: 'كلمة المرور الحالية غير صحيحة', SELF_LOCKOUT: 'لا يمكنك تغيير دورك أو إيقاف حسابك', BRANCH_REQUIRED: 'مدير الفرع يحتاج إلى فرع', NO_BRANCH: 'الحساب غير مرتبط بفرع', NO_EMPLOYEE: 'الحساب غير مرتبط بموظف',
    },
  },
  {
    app: { name: 'HR Management', switchLanguage: 'العربية', menu: 'Menu', signOut: 'Sign out', welcome: 'Welcome', noAccess: 'No pages are available to your account. Contact the system admin.' },
    common: {
      add: 'Add', edit: 'Edit', delete: 'Delete', save: 'Save', cancel: 'Cancel', close: 'Close', search: 'Search', all: 'All', choose: 'Choose…',
      yes: 'Yes', no: 'No', actions: 'Actions', empty: 'Nothing here yet', loading: 'Loading…', retry: 'Try again', saved: 'Saved', deleted: 'Deleted', done: 'Done',
      confirmDelete: 'Confirm deletion', confirmDeleteBody: '“{{name}}” will be deleted. Continue?', pageOf: 'Page {{page}} of {{pages}}', total: 'Total: {{total}}', next: 'Next', previous: 'Previous',
      name: 'Name', status: 'Status', date: 'Date', from: 'From', to: 'To', reason: 'Reason', approve: 'Approve', reject: 'Reject', active: 'Active', inactive: 'Inactive', notes: 'Notes',
    },
    auth: { title: 'Sign in', email: 'Email', password: 'Password', submit: 'Sign in', tagline: 'Attendance, payroll, and leave for every branch, in one place.' },
    account: { title: 'My account', current: 'Current password', next: 'New password', hint: 'At least 10 characters', change: 'Change password', changed: 'Password changed' },
    users: { title: 'Users & roles', add: 'New user', role: 'Role', lastLogin: 'Last sign-in', language: 'Language', never: 'Never', passwordEdit: 'New password (leave empty to keep the current one)' },
    audit: { title: 'Audit log', when: 'Time', who: 'User', action: 'Action', entity: 'Record', before: 'Before', after: 'After', details: 'Details', redacted: 'Values hidden: pay data' },
    settings: {
      title: 'System settings', branchManagerCanApprovePenalties: 'Branch managers can approve penalties', payrollDaysPerMonth: 'Days per month for the daily rate', workHoursPerDay: 'Work hours per day',
      overtimeRate: 'Overtime multiplier', absenceDeductionDays: 'Days deducted per day of absence',
    },
    enums: {
      role: { HR_MANAGER: 'HR manager', BRANCH_MANAGER: 'Branch manager', EMPLOYEE: 'Employee', SYSTEM_ADMIN: 'System admin' },
      language: { ar: 'العربية', en: 'English' },
    },
    errors: {
      UNKNOWN: 'Something went wrong. Try again.', NETWORK: 'Could not reach the server', VALIDATION_ERROR: 'Check the values you entered', BAD_CREDENTIALS: 'Wrong email or password', TOO_MANY_ATTEMPTS: 'Too many attempts. Try again later.',
      UNAUTHORIZED: 'Your session ended. Sign in again.', FORBIDDEN: 'You do not have permission to do this', NOT_FOUND: 'Record not found', DUPLICATE: 'A record with these values already exists', REFERENCE_CONFLICT: 'This record is linked to other data',
      WRONG_PASSWORD: 'The current password is wrong', SELF_LOCKOUT: 'You cannot change your own role or deactivate yourself', BRANCH_REQUIRED: 'A branch manager needs a branch', NO_BRANCH: 'This account has no branch', NO_EMPLOYEE: 'This account is not linked to an employee',
    },
  },
);
