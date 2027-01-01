import { defineStrings } from '../define';

export const attendance = defineStrings(
  {
    attendance: {
      title: 'الحضور والانصراف', mine: 'حضوري', checkIn: 'الحضور', checkOut: 'الانصراف', worked: 'ساعات العمل', late: 'التأخير', early: 'انصراف مبكر', overtime: 'وقت إضافي', manual: 'تسجيل يدوي', manualHint: 'يُسجَّل السبب واسمك في سجل التدقيق.',
      missing: 'لم تُسجَّل بصمة الانصراف', punches: 'البصمات', source: 'المصدر', recalculate: 'إعادة الحساب', recalculated: 'تمت إعادة الحساب', month: 'هذا الشهر', day: 'يوم', absentDays: 'أيام الغياب',
      exclude: 'استبعاد البصمة', excludeHint: 'لن تدخل هذه البصمة في حساب الحضور. تبقى محفوظة، ويُسجَّل السبب واسمك في سجل التدقيق.', restore: 'إعادة احتساب البصمة', excluded: 'مستبعدة', clockReason: 'ساعة الجهاز كانت متقدمة. سجّل الوقت الصحيح يدويًا.', counted: 'محتسبة',
    },
    settings: { duplicatePunchMinutes: 'تجاهل البصمة المكررة بعد الحضور خلال (دقيقة)', overtimeThresholdMinutes: 'أقل مدة تُحسب وقتًا إضافيًا (دقيقة)' },
    enums: {
      attendanceStatus: { PRESENT: 'حاضر', LATE: 'متأخر', EARLY_LEAVE: 'انصراف مبكر', ABSENT: 'غياب', LEAVE: 'إجازة', HOLIDAY: 'عطلة رسمية', DAY_OFF: 'عطلة أسبوعية' },
      punchSource: { DEVICE: 'جهاز البصمة', MANUAL: 'يدوي' },
    },
    errors: { OWN_ATTENDANCE: 'لا يمكنك تعديل حضورك بنفسك', FUTURE_PUNCH: 'هذا الوقت لم يأتِ بعد', DEVICE_PUNCH: 'لا يمكن حذف سجلات جهاز البصمة', SHIFT_IN_USE: 'توجد سجلات حضور على هذه الوردية. أنشئ وردية جديدة وأسندها بدلًا من تعديل المواعيد.' },
  },
  {
    attendance: {
      title: 'Attendance', mine: 'My attendance', checkIn: 'Check-in', checkOut: 'Check-out', worked: 'Hours worked', late: 'Late', early: 'Left early', overtime: 'Overtime', manual: 'Manual entry', manualHint: 'The reason and your name are kept in the audit log.',
      missing: 'No check-out recorded', punches: 'Punches', source: 'Source', recalculate: 'Recalculate', recalculated: 'Recalculated', month: 'This month', day: 'days', absentDays: 'Days absent',
      exclude: 'Exclude punch', excludeHint: 'This punch will not count towards attendance. It stays on record, and the reason and your name are kept in the audit log.', restore: 'Count this punch again', excluded: 'Excluded', clockReason: 'The device clock was ahead. Enter the right time manually.', counted: 'Counted',
    },
    settings: { duplicatePunchMinutes: 'Ignore repeat punches after check-in for (minutes)', overtimeThresholdMinutes: 'Shortest overtime that counts (minutes)' },
    enums: {
      attendanceStatus: { PRESENT: 'Present', LATE: 'Late', EARLY_LEAVE: 'Left early', ABSENT: 'Absent', LEAVE: 'On leave', HOLIDAY: 'Public holiday', DAY_OFF: 'Day off' },
      punchSource: { DEVICE: 'Device', MANUAL: 'Manual' },
    },
    errors: { OWN_ATTENDANCE: 'You cannot correct your own attendance', FUTURE_PUNCH: 'That time has not come yet', DEVICE_PUNCH: 'Device records cannot be deleted', SHIFT_IN_USE: 'This shift already has attendance. Create a new shift and assign it instead of changing the hours.' },
  },
);
