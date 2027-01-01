import { defineStrings } from '../define';

export const penalties = defineStrings(
  {
    penalties: {
      title: 'الجزاءات والسلف', mine: 'الجزاءات', penalties: 'الجزاءات', types: 'أنواع الجزاءات', advances: 'السلف', add: 'تسجيل جزاء', addAdvance: 'سلفة جديدة', type: 'نوع الجزاء', method: 'طريقة الخصم', value: 'القيمة', valueHint: 'اتركها فارغة لاستخدام قيمة النوع', effect: 'الخصم',
      attach: 'إرفاق ملف', attachment: 'المرفق', amount: 'المبلغ', installments: 'عدد الأقساط', startMonth: 'شهر أول قسط', paid: 'المسدد', daysEffect: '{{value}} يوم', noEffect: 'بدون خصم',
    },
    enums: { penaltyMethod: { WARNING: 'إنذار بدون خصم', DAYS: 'خصم أيام', FIXED: 'مبلغ ثابت' } },
    notifications: { types: { PENALTY_REQUESTED: 'جزاء ينتظر الاعتماد على {{employee}} بتاريخ {{date}}', PENALTY_APPROVED: 'سُجّل عليك جزاء «{{type}}» بتاريخ {{date}}', PENALTY_CANCELLED: 'أُلغي جزاء «{{type}}» بتاريخ {{date}}' } },
    errors: {
      WARNING_HAS_VALUE: 'الإنذار ليس له خصم', PENALTY_VALUE: 'القيمة يجب أن تكون أكبر من صفر، وبحد أقصى 30 يومًا', FUTURE_DATE: 'هذا التاريخ لم يأتِ بعد', PENALTY_TYPE_UNAVAILABLE: 'نوع الجزاء غير متاح', PENALTY_APPROVAL_DISABLED: 'اعتماد الجزاءات متاح لإدارة الموارد البشرية فقط',
      INSTALLMENT_TOO_SMALL: 'المبلغ صغير على هذا العدد من الأقساط', ADVANCE_IN_REPAYMENT: 'تم خصم أقساط من هذه السلفة بالفعل',
    },
  },
  {
    penalties: {
      title: 'Penalties & advances', mine: 'Penalties', penalties: 'Penalties', types: 'Penalty types', advances: 'Advances', add: 'Record penalty', addAdvance: 'New advance', type: 'Penalty type', method: 'Deduction method', value: 'Value', valueHint: 'Leave empty to use the value of the type', effect: 'Deduction',
      attach: 'Attach file', attachment: 'Attachment', amount: 'Amount', installments: 'Installments', startMonth: 'First installment month', paid: 'Repaid', daysEffect: '{{value}} days', noEffect: 'None',
    },
    enums: { penaltyMethod: { WARNING: 'Warning, no deduction', DAYS: 'Days of pay', FIXED: 'Fixed amount' } },
    notifications: { types: { PENALTY_REQUESTED: 'A penalty for {{employee}} on {{date}} needs approval', PENALTY_APPROVED: 'You received a penalty, “{{type}}”, dated {{date}}', PENALTY_CANCELLED: 'The penalty “{{type}}” dated {{date}} was cancelled' } },
    errors: {
      WARNING_HAS_VALUE: 'A warning has no deduction', PENALTY_VALUE: 'The value must be above zero, and at most 30 days', FUTURE_DATE: 'That date has not come yet', PENALTY_TYPE_UNAVAILABLE: 'This penalty type is not available', PENALTY_APPROVAL_DISABLED: 'Only HR can decide penalties',
      INSTALLMENT_TOO_SMALL: 'The amount is too small for this many installments', ADVANCE_IN_REPAYMENT: 'Installments of this advance have already been deducted',
    },
  },
);
