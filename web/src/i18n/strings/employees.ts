import { defineStrings } from '../define';

export const employees = defineStrings(
  {
    employees: {
      title: 'الموظفون', add: 'موظف جديد', myProfile: 'ملفي', code: 'كود الموظف', codeHint: 'يُنشأ تلقائيًا إذا تُرك فارغًا', nationalId: 'الرقم القومي', hireDate: 'تاريخ التعيين', endDate: 'تاريخ انتهاء الخدمة', manager: 'المدير المباشر',
      phone: 'الهاتف', address: 'العنوان', deviceUserId: 'رقم جهاز البصمة', deviceHint: 'رقم المستخدم على جهاز بصمة الفرع', open: 'فتح الملف', back: 'كل الموظفين', document: 'المستند', documentType: 'نوع المستند',
      upload: 'رفع مستند', fileHint: 'PDF أو JPEG أو PNG حتى 5 ميجابايت', download: 'تنزيل', terminate: 'إنهاء الخدمة', terminateBody: 'سيبقى السجل محفوظًا، ويُغلق حساب الموظف.', terminated: 'تم إنهاء الخدمة', headcount: 'عدد الموظفين', employee: 'الموظف', all: 'كل الموظفين',
      find: 'ابحث عن موظف بالاسم أو الكود أو الهاتف', findNone: 'لا يوجد موظف بهذا البحث', findMore: 'يوجد {{count}} غيرهم. اكتب المزيد للتحديد.', findFailed: 'تعذر البحث. حاول مرة أخرى.',
    },
    profile: {
      overview: 'نظرة عامة', thisMonth: 'هذا الشهر', work: 'العمل', personal: 'البيانات الشخصية', today: 'اليوم', hours: 'مواعيد العمل', penalties: 'كل الجزاءات المعتمدة', missingPapers: 'أوراق ناقصة', leaveLeft: 'المتبقي من الإجازات', changes: 'سجل التعديلات',
    },
    photo: {
      title: 'الصورة الشخصية', change: 'تغيير الصورة الشخصية', upload: 'رفع صورة', remove: 'إزالة الصورة', useDevice: 'استخدم صورة جهاز البصمة', requested: 'ستصل الصورة من الجهاز خلال دقيقة تقريبًا',
      fromDevice: 'هذه الصورة من جهاز البصمة، وتتحدث وحدها إذا تغيرت على الجهاز.', manual: 'هذه الصورة مرفوعة من النظام، ولن يغيرها جهاز البصمة.', none: 'لا توجد صورة بعد.',
    },
    papers: {
      title: 'متابعة الأوراق', state: 'الأوراق', complete: 'مكتملة', incomplete: 'ناقصة', missingCount: 'ناقص {{count}}', required: 'الأوراق المطلوبة', files: 'كل الملفات', upload: 'رفع',
      uploaded: 'موجودة', missing: 'ناقصة', exempt: 'لا تلزمه', notNeeded: 'لا تلزم هذا الموظف', needAgain: 'اجعلها مطلوبة',
      types: 'أنواع الأوراق', addType: 'نوع جديد', typesIntro: 'حدد الأوراق المطلوبة من كل موظف. الورقة الاختيارية يمكن رفعها، لكنها لا تُحسب ناقصة.', requirement: 'الإلزام', isRequired: 'مطلوبة', optional: 'اختيارية', requiredOfAll: 'مطلوبة من كل موظف',
    },
    users: { employeeCode: 'كود الموظف' },
    enums: {
      employeeStatus: { ACTIVE: 'نشط', SUSPENDED: 'موقوف', ON_LEAVE: 'في إجازة', TERMINATED: 'منتهي الخدمة' },
    },
    errors: {
      OTHER_BRANCH: 'السجل يخص فرعًا آخر', DEPARTMENT_MISMATCH: 'القسم يتبع فرعًا آخر', MANAGER_LOOP: 'لا يمكن أن يكون الموظف مديرًا لنفسه، مباشرة أو عبر آخرين', MANAGER_UNKNOWN: 'المدير غير موجود', ALREADY_TERMINATED: 'خدمة الموظف منتهية بالفعل',
      TERMINATION_BEFORE_HIRE: 'تاريخ الانتهاء قبل تاريخ التعيين', DOCUMENT_TYPE_UNAVAILABLE: 'نوع الورقة موقوف', FILE_REQUIRED: 'اختر ملفًا', FILE_TYPE: 'الملفات المقبولة: PDF وJPEG وPNG', FILE_TOO_LARGE: 'الملف كبير جدًا', EMPLOYEE_REQUIRED: 'حساب الموظف يحتاج إلى كود موظف', EMPLOYEE_CODE_UNKNOWN: 'لا يوجد موظف بهذا الكود',
    },
  },
  {
    employees: {
      title: 'Employees', add: 'New employee', myProfile: 'My profile', code: 'Employee code', codeHint: 'Generated when left empty', nationalId: 'National ID', hireDate: 'Hire date', endDate: 'End of service', manager: 'Direct manager',
      phone: 'Phone', address: 'Address', deviceUserId: 'Device number', deviceHint: 'User number on the branch fingerprint device', open: 'Open profile', back: 'All employees', document: 'Document', documentType: 'Document type',
      upload: 'Upload document', fileHint: 'PDF, JPEG, or PNG, up to 5 MB', download: 'Download', terminate: 'End service', terminateBody: 'The record is kept, and the employee’s account is closed.', terminated: 'Service ended', headcount: 'Headcount', employee: 'Employee', all: 'All employees',
      find: 'Find an employee by name, code, or phone', findNone: 'No employee matches', findMore: '{{count}} more. Type more to narrow them down.', findFailed: 'The search failed. Try again.',
    },
    profile: {
      overview: 'Overview', thisMonth: 'This month', work: 'Work', personal: 'Personal details', today: 'Today', hours: 'Working hours', penalties: 'All approved penalties', missingPapers: 'Missing papers', leaveLeft: 'Leave remaining', changes: 'Changes',
    },
    photo: {
      title: 'Profile picture', change: 'Change the profile picture', upload: 'Upload a picture', remove: 'Remove the picture', useDevice: 'Use the fingerprint device’s photo', requested: 'The photo will arrive from the device in about a minute',
      fromDevice: 'This picture comes from the fingerprint device, and follows any change made there.', manual: 'This picture was uploaded here, and the fingerprint device will not replace it.', none: 'There is no picture yet.',
    },
    papers: {
      title: 'Papers', state: 'Papers', complete: 'Complete', incomplete: 'Incomplete', missingCount: '{{count}} missing', required: 'Required papers', files: 'All files', upload: 'Upload',
      uploaded: 'On file', missing: 'Missing', exempt: 'Not needed', notNeeded: 'Not needed from this employee', needAgain: 'Require it',
      types: 'Document types', addType: 'New type', typesIntro: 'Choose the papers every employee must hand in. An optional paper can be uploaded, but never counts as missing.', requirement: 'Requirement', isRequired: 'Required', optional: 'Optional', requiredOfAll: 'Required of every employee',
    },
    users: { employeeCode: 'Employee code' },
    enums: {
      employeeStatus: { ACTIVE: 'Active', SUSPENDED: 'Suspended', ON_LEAVE: 'On leave', TERMINATED: 'Left' },
    },
    errors: {
      OTHER_BRANCH: 'This record belongs to another branch', DEPARTMENT_MISMATCH: 'The department belongs to another branch', MANAGER_LOOP: 'An employee cannot report to themselves, directly or through others', MANAGER_UNKNOWN: 'The manager does not exist', ALREADY_TERMINATED: 'This employee has already left',
      TERMINATION_BEFORE_HIRE: 'The end date is before the hire date', DOCUMENT_TYPE_UNAVAILABLE: 'This document type is switched off', FILE_REQUIRED: 'Choose a file', FILE_TYPE: 'Accepted files: PDF, JPEG, and PNG', FILE_TOO_LARGE: 'The file is too large', EMPLOYEE_REQUIRED: 'An employee account needs an employee code', EMPLOYEE_CODE_UNKNOWN: 'No employee has this code',
    },
  },
);
