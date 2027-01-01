import { defineStrings } from '../define';

export const dashboard = defineStrings(
  {
    dashboard: {
      title: 'لوحة المتابعة', updated: 'آخر تحديث {{time}}', employees: 'إجمالي الموظفين', present: 'الحاضرون اليوم', absent: 'الغائبون اليوم', late: 'المتأخرون اليوم', onLeave: 'في إجازة اليوم', rate: 'نسبة الحضور', alerts: 'يحتاج إلى متابعة', allClear: 'لا يوجد ما يحتاج إلى متابعة',
      pendingLeaves: 'طلبات إجازة معلقة', pendingPermissions: 'طلبات إذن معلقة', pendingPenalties: 'جزاءات تنتظر الاعتماد', wrongClock: 'ساعة الجهاز غير مضبوطة: {{name}}، فرع {{branch}}', offline: 'جهاز غير متصل: {{name}}، فرع {{branch}}', lastSeen: 'آخر اتصال {{time}}', neverSeen: 'لم يتصل من قبل',
      trend: 'نسبة الحضور في آخر 14 يومًا', byBranch: 'الموظفون حسب الفرع', byDepartment: 'الموظفون حسب القسم', noDepartment: 'بدون قسم', other: 'أخرى', table: 'عرض كجدول', noWork: 'لا يوجد دوام', presentShort: 'حاضر', absentShort: 'غائب', lateShort: 'متأخر', headcount: 'عدد الموظفين',
    },
  },
  {
    dashboard: {
      title: 'Dashboard', updated: 'Updated {{time}}', employees: 'Total employees', present: 'Present today', absent: 'Absent today', late: 'Late today', onLeave: 'On leave today', rate: 'Attendance rate', alerts: 'Needs attention', allClear: 'Nothing needs attention',
      pendingLeaves: 'Leave requests waiting', pendingPermissions: 'Permission requests waiting', pendingPenalties: 'Penalties awaiting approval', wrongClock: 'Wrong device clock: {{name}}, {{branch}} branch', offline: 'Device offline: {{name}}, {{branch}} branch', lastSeen: 'Last seen {{time}}', neverSeen: 'Never connected',
      trend: 'Attendance rate, last 14 days', byBranch: 'Employees by branch', byDepartment: 'Employees by department', noDepartment: 'No department', other: 'Other', table: 'View as table', noWork: 'No work scheduled', presentShort: 'Present', absentShort: 'Absent', lateShort: 'Late', headcount: 'Employees',
    },
  },
);
