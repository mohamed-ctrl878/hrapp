import { defineStrings } from '../define';

export const penalties = defineStrings(
  {
    penalties: {
      title: 'الجزاءات والسلف', mine: 'الجزاءات', penalties: 'الجزاءات', types: 'أنواع الجزاءات', advances: 'السلف', add: 'تسجيل جزاء', addAdvance: 'سلفة جديدة', type: 'نوع الجزاء', method: 'طريقة الخصم', value: 'القيمة', valueHint: 'اتركها فارغة لاستخدام قيمة النوع', effect: 'الخصم',
      attach: 'إرفاق ملف', attachment: 'المرفق', amount: 'المبلغ', installments: 'عدد الأقساط', startMonth: 'شهر أول قسط', paid: 'المسدد', daysEffect: '{{value}} يوم', noEffect: 'بدون خصم',
      autoReason: '{{rule}}: {{trigger}}، المرة رقم {{occurrence}}', autoReasonMinutes: '{{rule}}: {{trigger}} ({{minutes}} دقيقة)، المرة رقم {{occurrence}}',
    },
    rules: {
      title: 'لائحة الجزاءات', add: 'قاعدة جديدة', intro: 'كل قاعدة تحوّل مخالفة في الحضور إلى جزاء تلقائيًا. إذا انطبقت أكثر من قاعدة على المخالفة نفسها، تُطبق قاعدة القسم ثم الفرع ثم العامة، ومنها صاحبة أعلى عدد دقائق.',
      trigger: 'المخالفة', minMinutes: 'تبدأ من (دقيقة)', from: 'من {{minutes}} دقيقة', scope: 'تسري على', everyone: 'كل الفروع', branchHint: 'اتركه فارغًا لتسري على كل الفروع', period: 'عدّ التكرار', step1: 'المرة الأولى', step2: 'المرة الثانية', step3: 'المرة الثالثة', step4: 'المرة الرابعة', step5: 'المرة الخامسة', step6: 'المرة السادسة',
      stepHint: 'آخر جزاء تحدده يتكرر مع كل مرة بعده', steps: 'الجزاءات بالترتيب', time: 'أثرها على المرتب', penaltyOnly: 'الجزاء فقط', penaltyAndTime: 'الجزاء + خصم الوقت', penaltyOnlyLong: 'الجزاء فقط، بدون خصم دقائق التأخير أو يوم الغياب', penaltyAndTimeLong: 'الجزاء، بالإضافة إلى خصم دقائق التأخير أو يوم الغياب',
      approval: 'التطبيق', auto: 'تلقائي', manual: 'بعد الاعتماد', autoApprove: 'يُطبق تلقائيًا بدون اعتماد', startDate: 'تسري من', startHint: 'المخالفات قبل هذا التاريخ لا تُحاسب',
      apply: 'تطبيق الآن', applied: 'جزاءات جديدة: {{created}}، معدّلة: {{updated}}، ملغاة: {{withdrawn}}', preview: 'تجربة القاعدة', previewIntro: 'ما كانت ستفعله هذه القاعدة وحدها في هذا الشهر. لا يُحفظ شيء.', occurrence: 'المرة', minutes: 'الدقائق',
      summary: 'المخالفات: {{count}}، الموظفون: {{employees}}، الأيام المخصومة: {{days}}، المبالغ الثابتة: {{amount}}',
    },
    rewards: {
      title: 'حوافز الانتظام', add: 'حافز جديد', intro: 'يُضاف الحافز إلى المرتب عند احتساب شهر منتهٍ لمن عمل الشهر كاملًا ولم يتجاوز الحدود. من يستحق أكثر من حافز يحصل على الأعلى قيمة فقط.', method: 'طريقة الحساب', value: 'قيمة الحافز',
      maxLateDays: 'أقصى أيام تأخير أو انصراف مبكر', maxAbsentDays: 'أقصى أيام غياب', maxLeaveDays: 'أقصى أيام إجازة', leaveHint: 'اتركه فارغًا إذا كانت الإجازة لا تؤثر', startMonth: 'يبدأ من شهر', limits: 'الشروط', summary: 'تأخير: {{late}}، غياب: {{absent}}، إجازة: {{leave}}', anyLeave: 'لا تؤثر',
    },
    settings: { latenessDeductionRate: 'معامل خصم دقائق التأخير والانصراف المبكر (0 = بدون خصم)', penaltyRuleDelayHours: 'مهلة تصحيح الحضور قبل تطبيق لائحة الجزاءات (ساعة)' },
    enums: {
      penaltyMethod: { WARNING: 'إنذار بدون خصم', DAYS: 'خصم أيام', FIXED: 'مبلغ ثابت' },
      violation: { LATE: 'تأخير', EARLY_LEAVE: 'انصراف مبكر', ABSENCE: 'غياب بدون إجازة', MISSING_CHECK_OUT: 'عدم تسجيل الانصراف' },
      rewardMethod: { DAYS: 'أجر أيام', FIXED: 'مبلغ ثابت' },
      repeatPeriod: { MONTH: 'يبدأ من جديد كل شهر', YEAR: 'يبدأ من جديد كل سنة' },
    },
    notifications: { types: { PENALTY_RULES_PENDING: 'جزاءات من اللائحة تنتظر الاعتماد. العدد: {{count}}', PENALTY_REQUESTED: 'جزاء ينتظر الاعتماد على {{employee}} بتاريخ {{date}}', PENALTY_APPROVED: 'سُجّل عليك جزاء «{{type}}» بتاريخ {{date}}', PENALTY_CANCELLED: 'أُلغي جزاء «{{type}}» بتاريخ {{date}}' } },
    errors: {
      WARNING_HAS_VALUE: 'الإنذار ليس له خصم', PENALTY_VALUE: 'القيمة يجب أن تكون أكبر من صفر، وبحد أقصى 30 يومًا', FUTURE_DATE: 'هذا التاريخ لم يأتِ بعد', PENALTY_TYPE_UNAVAILABLE: 'نوع الجزاء غير متاح', PENALTY_APPROVAL_DISABLED: 'اعتماد الجزاءات متاح لإدارة الموارد البشرية فقط',
      INSTALLMENT_TOO_SMALL: 'المبلغ صغير على هذا العدد من الأقساط', ADVANCE_IN_REPAYMENT: 'تم خصم أقساط من هذه السلفة بالفعل',
    },
  },
  {
    penalties: {
      title: 'Penalties & advances', mine: 'Penalties', penalties: 'Penalties', types: 'Penalty types', advances: 'Advances', add: 'Record penalty', addAdvance: 'New advance', type: 'Penalty type', method: 'Deduction method', value: 'Value', valueHint: 'Leave empty to use the value of the type', effect: 'Deduction',
      attach: 'Attach file', attachment: 'Attachment', amount: 'Amount', installments: 'Installments', startMonth: 'First installment month', paid: 'Repaid', daysEffect: '{{value}} days', noEffect: 'None',
      autoReason: '{{rule}}: {{trigger}}, time no. {{occurrence}}', autoReasonMinutes: '{{rule}}: {{trigger}} ({{minutes}} minutes), time no. {{occurrence}}',
    },
    rules: {
      title: 'Penalty rules', add: 'New rule', intro: 'Each rule turns an attendance violation into a penalty by itself. When several rules fit the same violation, the department’s comes before the branch’s, then the general one, and among those the one with the most minutes.',
      trigger: 'Violation', minMinutes: 'Starts at (minutes)', from: 'from {{minutes}} minutes', scope: 'Applies to', everyone: 'All branches', branchHint: 'Leave empty for all branches', period: 'Counting repeats', step1: 'First time', step2: 'Second time', step3: 'Third time', step4: 'Fourth time', step5: 'Fifth time', step6: 'Sixth time',
      stepHint: 'The last penalty you choose repeats every time after it', steps: 'Penalties in order', time: 'Effect on pay', penaltyOnly: 'Penalty only', penaltyAndTime: 'Penalty + lost time', penaltyOnlyLong: 'Penalty only, without deducting the late minutes or absent day', penaltyAndTimeLong: 'Penalty, as well as deducting the late minutes or absent day',
      approval: 'Takes effect', auto: 'Automatically', manual: 'After approval', autoApprove: 'Takes effect without approval', startDate: 'In force from', startHint: 'Violations before this date are left alone',
      apply: 'Apply now', applied: 'New penalties: {{created}}, changed: {{updated}}, withdrawn: {{withdrawn}}', preview: 'Try the rule', previewIntro: 'What this rule alone would have done in this month. Nothing is saved.', occurrence: 'Time no.', minutes: 'Minutes',
      summary: 'Violations: {{count}}, employees: {{employees}}, days deducted: {{days}}, fixed amounts: {{amount}}',
    },
    rewards: {
      title: 'Attendance rewards', add: 'New reward', intro: 'The reward is added to pay when an ended month is calculated, for people who worked the whole month and stayed within the limits. Someone who earns several gets the largest only.', method: 'Calculated as', value: 'Reward value',
      maxLateDays: 'Most days late or left early', maxAbsentDays: 'Most days absent', maxLeaveDays: 'Most days on leave', leaveHint: 'Leave empty if leave does not matter', startMonth: 'Starts in', limits: 'Limits', summary: 'late: {{late}}, absent: {{absent}}, leave: {{leave}}', anyLeave: 'does not matter',
    },
    settings: { latenessDeductionRate: 'Multiplier for lateness and early departure deductions (0 = none)', penaltyRuleDelayHours: 'Time to correct attendance before penalty rules apply (hours)' },
    enums: {
      penaltyMethod: { WARNING: 'Warning, no deduction', DAYS: 'Days of pay', FIXED: 'Fixed amount' },
      violation: { LATE: 'Lateness', EARLY_LEAVE: 'Early departure', ABSENCE: 'Absence without leave', MISSING_CHECK_OUT: 'No check-out' },
      rewardMethod: { DAYS: 'Days of pay', FIXED: 'Fixed amount' },
      repeatPeriod: { MONTH: 'Starts again every month', YEAR: 'Starts again every year' },
    },
    notifications: { types: { PENALTY_RULES_PENDING: 'Penalties from the rules need approval. Count: {{count}}', PENALTY_REQUESTED: 'A penalty for {{employee}} on {{date}} needs approval', PENALTY_APPROVED: 'You received a penalty, “{{type}}”, dated {{date}}', PENALTY_CANCELLED: 'The penalty “{{type}}” dated {{date}} was cancelled' } },
    errors: {
      WARNING_HAS_VALUE: 'A warning has no deduction', PENALTY_VALUE: 'The value must be above zero, and at most 30 days', FUTURE_DATE: 'That date has not come yet', PENALTY_TYPE_UNAVAILABLE: 'This penalty type is not available', PENALTY_APPROVAL_DISABLED: 'Only HR can decide penalties',
      INSTALLMENT_TOO_SMALL: 'The amount is too small for this many installments', ADVANCE_IN_REPAYMENT: 'Installments of this advance have already been deducted',
    },
  },
);
