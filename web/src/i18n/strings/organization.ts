import { defineStrings } from '../define';

export const organization = defineStrings(
  {
    org: {
      title: 'الفروع والهيكل', branches: 'الفروع', departments: 'الأقسام', positions: 'الوظائف', grades: 'الرتب', branch: 'الفرع', department: 'القسم', position: 'الوظيفة', grade: 'الرتبة',
      code: 'الكود', nameEn: 'الاسم بالإنجليزية', location: 'الموقع', timezone: 'المنطقة الزمنية', workStart: 'بداية العمل', workEnd: 'نهاية العمل', offDays: 'العطلة الأسبوعية',
      description: 'الوصف', level: 'المستوى', minSalary: 'أقل مرتب', maxSalary: 'أعلى مرتب', hours: 'مواعيد العمل',
    },
    enums: { weekday: { 0: 'الأحد', 1: 'الاثنين', 2: 'الثلاثاء', 3: 'الأربعاء', 4: 'الخميس', 5: 'الجمعة', 6: 'السبت' } },
    errors: { INVALID_SALARY_BAND: 'أعلى مرتب أقل من أقل مرتب' },
  },
  {
    org: {
      title: 'Branches & structure', branches: 'Branches', departments: 'Departments', positions: 'Positions', grades: 'Grades', branch: 'Branch', department: 'Department', position: 'Position', grade: 'Grade',
      code: 'Code', nameEn: 'Name in English', location: 'Location', timezone: 'Time zone', workStart: 'Work starts', workEnd: 'Work ends', offDays: 'Weekly days off',
      description: 'Description', level: 'Level', minSalary: 'Minimum salary', maxSalary: 'Maximum salary', hours: 'Work hours',
    },
    enums: { weekday: { 0: 'Sunday', 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday' } },
    errors: { INVALID_SALARY_BAND: 'The maximum salary is below the minimum' },
  },
);
