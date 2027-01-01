import { defineStrings } from '../define';

export const leaves = defineStrings(
  {
    leaves: {
      title: 'الإجازات والأذونات', leaves: 'الإجازات', permissions: 'الأذونات', types: 'أنواع الإجازات', type: 'نوع الإجازة', request: 'طلب إجازة', requestPermission: 'طلب إذن', days: 'أيام العمل', annualDays: 'الرصيد السنوي (أيام)', annualHint: 'اتركه فارغًا إذا كان بلا حد', paid: 'مدفوعة', unpaid: 'بدون مرتب', unlimited: 'بلا حد',
      balance: 'رصيد الإجازات', entitled: 'المستحق', used: 'المستخدم', remaining: 'المتبقي', adjust: 'تعديل الرصيد', cancel: 'إلغاء الطلب', note: 'ملاحظة القرار', time: 'الوقت', approved: 'تم الاعتماد', rejected: 'تم الرفض', cancelled: 'تم الإلغاء', permissionHint: 'حتى 4 ساعات',
    },
    enums: { requestStatus: { PENDING: 'معلق', APPROVED: 'معتمد', REJECTED: 'مرفوض', CANCELLED: 'ملغى' } },
    notifications: {
      types: {
        LEAVE_REQUESTED: 'طلب إجازة من {{employee}}: من {{from}} إلى {{to}}', LEAVE_APPROVED: 'تم اعتماد إجازتك من {{from}} إلى {{to}}', LEAVE_REJECTED: 'تم رفض إجازتك من {{from}} إلى {{to}}', LEAVE_CANCELLED: 'أُلغيت إجازتك من {{from}} إلى {{to}}',
        PERMISSION_REQUESTED: 'طلب إذن من {{employee}} يوم {{date}}، من {{from}} إلى {{to}}', PERMISSION_APPROVED: 'تم اعتماد إذنك يوم {{date}}', PERMISSION_REJECTED: 'تم رفض إذنك يوم {{date}}', PERMISSION_CANCELLED: 'أُلغي إذنك يوم {{date}}',
      },
    },
    errors: {
      OWN_REQUESTS_ONLY: 'يمكنك تقديم طلباتك فقط', NOT_CANCELLABLE: 'لم يعد من الممكن إلغاء هذا الطلب', OWN_REQUEST: 'لا يمكنك اعتماد طلبك بنفسك', ALREADY_DECIDED: 'تم البت في هذا الطلب من قبل', SPANS_TWO_YEARS: 'قدّم طلبًا لكل سنة، لأن الرصيد سنوي', LEAVE_TYPE_UNAVAILABLE: 'نوع الإجازة غير متاح',
      NO_WORK_DAYS: 'هذه الأيام عطلة بالفعل', LEAVE_OVERLAP: 'يوجد طلب آخر يغطي بعض هذه الأيام', INSUFFICIENT_BALANCE: 'الرصيد غير كافٍ', PERMISSION_LENGTH: 'الإذن حتى 4 ساعات. استخدم إجازة لمدة أطول.', PERMISSION_OVERLAP: 'يوجد إذن آخر في هذا الوقت',
    },
  },
  {
    leaves: {
      title: 'Leave & permissions', leaves: 'Leave', permissions: 'Permissions', types: 'Leave types', type: 'Leave type', request: 'Request leave', requestPermission: 'Request permission', days: 'Work days', annualDays: 'Yearly allowance (days)', annualHint: 'Leave empty for no limit', paid: 'Paid', unpaid: 'Unpaid', unlimited: 'No limit',
      balance: 'Leave balance', entitled: 'Allowance', used: 'Used', remaining: 'Remaining', adjust: 'Adjust allowance', cancel: 'Cancel request', note: 'Decision note', time: 'Time', approved: 'Approved', rejected: 'Rejected', cancelled: 'Cancelled', permissionHint: 'Up to 4 hours',
    },
    enums: { requestStatus: { PENDING: 'Pending', APPROVED: 'Approved', REJECTED: 'Rejected', CANCELLED: 'Cancelled' } },
    notifications: {
      types: {
        LEAVE_REQUESTED: '{{employee}} requested leave from {{from}} to {{to}}', LEAVE_APPROVED: 'Your leave from {{from}} to {{to}} was approved', LEAVE_REJECTED: 'Your leave from {{from}} to {{to}} was rejected', LEAVE_CANCELLED: 'Your leave from {{from}} to {{to}} was cancelled',
        PERMISSION_REQUESTED: '{{employee}} requested permission on {{date}}, {{from}} to {{to}}', PERMISSION_APPROVED: 'Your permission on {{date}} was approved', PERMISSION_REJECTED: 'Your permission on {{date}} was rejected', PERMISSION_CANCELLED: 'Your permission on {{date}} was cancelled',
      },
    },
    errors: {
      OWN_REQUESTS_ONLY: 'You can only file your own requests', NOT_CANCELLABLE: 'This request can no longer be cancelled', OWN_REQUEST: 'Someone else must decide your request', ALREADY_DECIDED: 'This request has already been decided', SPANS_TWO_YEARS: 'File one request for each year, because balances are yearly', LEAVE_TYPE_UNAVAILABLE: 'This leave type is not available',
      NO_WORK_DAYS: 'These dates are already days off', LEAVE_OVERLAP: 'Another request covers some of these dates', INSUFFICIENT_BALANCE: 'The balance is not enough', PERMISSION_LENGTH: 'A permission lasts up to 4 hours. Use leave for longer.', PERMISSION_OVERLAP: 'Another permission covers this time',
    },
  },
);
