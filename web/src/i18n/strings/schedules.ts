import { defineStrings } from '../define';

export const schedules = defineStrings(
  {
    shifts: {
      title: 'الورديات والجداول', shifts: 'الورديات', assignments: 'إسناد الورديات', holidays: 'العطلات الرسمية', start: 'البداية', end: 'النهاية', grace: 'فترة السماح (دقيقة)', break: 'الراحة (دقيقة)', allBranches: 'كل الفروع',
      assign: 'إسناد وردية', target: 'الإسناد إلى', toEmployee: 'موظف', toDepartment: 'قسم كامل', pattern: 'نمط الورديات', patternHint: 'أضف أكثر من خطوة للورديات المتغيرة. يتكرر النمط من تاريخ البداية.', addStep: 'إضافة خطوة', days: 'أيام', rest: 'راحة', shift: 'الوردية',
      fromDate: 'من تاريخ', toDate: 'إلى تاريخ', open: 'مستمر', schedule: 'الجدول', day: 'اليوم', holiday: 'عطلة رسمية', off: 'عطلة أسبوعية', defaultHours: 'مواعيد الفرع', holidayName: 'العطلة', confirmRemove: 'إلغاء الإسناد',
    },
    errors: {
      INVALID_RANGE: 'تاريخ النهاية قبل تاريخ البداية', RANGE_TOO_LONG: 'الفترة طويلة جدًا', SHIFT_EMPTY: 'بداية الوردية ونهايتها في نفس الوقت', BREAK_TOO_LONG: 'الراحة بطول الوردية', SHIFT_NOT_AVAILABLE: 'الوردية غير موجودة أو تخص فرعًا آخر',
    },
  },
  {
    shifts: {
      title: 'Shifts & schedules', shifts: 'Shifts', assignments: 'Assignments', holidays: 'Public holidays', start: 'Start', end: 'End', grace: 'Grace period (minutes)', break: 'Break (minutes)', allBranches: 'All branches',
      assign: 'Assign a shift', target: 'Assign to', toEmployee: 'An employee', toDepartment: 'A whole department', pattern: 'Shift pattern', patternHint: 'Add steps for rotating shifts. The pattern repeats from the start date.', addStep: 'Add step', days: 'Days', rest: 'Rest', shift: 'Shift',
      fromDate: 'From date', toDate: 'To date', open: 'Ongoing', schedule: 'Schedule', day: 'Day', holiday: 'Public holiday', off: 'Day off', defaultHours: 'Branch hours', holidayName: 'Holiday', confirmRemove: 'Remove assignment',
    },
    errors: {
      INVALID_RANGE: 'The end date is before the start date', RANGE_TOO_LONG: 'The date range is too long', SHIFT_EMPTY: 'The shift starts and ends at the same time', BREAK_TOO_LONG: 'The break is as long as the shift', SHIFT_NOT_AVAILABLE: 'The shift does not exist or belongs to another branch',
    },
  },
);
