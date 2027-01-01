import { useTranslation } from 'react-i18next';
import { formatNumber, formatMonth, today } from '../lib/format';
import { branchSource, departmentSource, enumOptions, localName, type Named } from '../lib/options';
import { CrudPage } from './CrudPage';
import { type PenaltyEffect, useEffectText } from './penalty-effect';
import { Badge } from './ui';

interface Reward extends Named, PenaltyEffect {
  maxLateDays: number; maxAbsentDays: number; maxLeaveDays: number | null; startMonth: string; isActive: boolean; branch: Named | null; department: Named | null;
}

/** Bonuses for a month of good attendance. */
export const Rewards = () => {
  const { t } = useTranslation();
  const effect = useEffectText();
  return (
    <>
      <p className="muted intro">{t('rewards.intro')}</p>
      <CrudPage<Reward> embedded title={t('rewards.title')} path="/attendance-rewards" canWrite canDelete addLabel={t('rewards.add')} nameOf={localName}
        defaults={{ method: 'FIXED', maxLateDays: 0, maxAbsentDays: 0, startMonth: today().slice(0, 7), isActive: true }}
        columns={[
          { key: 'name', label: t('common.name'), render: localName },
          { key: 'value', label: t('rewards.value'), render: effect },
          { key: 'limits', label: t('rewards.limits'), render: (r) => t('rewards.summary', { late: formatNumber(r.maxLateDays), absent: formatNumber(r.maxAbsentDays), leave: r.maxLeaveDays === null ? t('rewards.anyLeave') : formatNumber(r.maxLeaveDays) }) },
          { key: 'scope', label: t('rules.scope'), render: (r) => [r.branch, r.department].filter(Boolean).map(localName).join(' · ') || t('rules.everyone') },
          { key: 'startMonth', label: t('rewards.startMonth'), render: (r) => formatMonth(r.startMonth) },
          { key: 'isActive', label: t('common.status'), render: (r) => <Badge tone={r.isActive ? 'good' : 'neutral'}>{t(r.isActive ? 'common.active' : 'common.inactive')}</Badge> },
        ]}
        fields={[
          { name: 'name', label: t('common.name'), required: true }, { name: 'nameEn', label: t('org.nameEn') },
          { name: 'method', label: t('rewards.method'), type: 'select', required: true, options: enumOptions('rewardMethod', ['FIXED', 'DAYS']) },
          { name: 'value', label: t('rewards.value'), type: 'number', required: true, min: 0.01 },
          { name: 'maxLateDays', label: t('rewards.maxLateDays'), type: 'number', required: true, min: 0, step: '1' },
          { name: 'maxAbsentDays', label: t('rewards.maxAbsentDays'), type: 'number', required: true, min: 0, step: '1' },
          { name: 'maxLeaveDays', label: t('rewards.maxLeaveDays'), type: 'number', min: 0, step: '1', hint: t('rewards.leaveHint') },
          { name: 'startMonth', label: t('rewards.startMonth'), type: 'month', required: true },
          { name: 'branchId', label: t('org.branch'), type: 'select', source: branchSource, clears: ['departmentId'], hint: t('rules.branchHint') },
          { name: 'departmentId', label: t('org.department'), type: 'select', source: departmentSource },
          { name: 'isActive', label: t('common.active'), type: 'checkbox' },
        ]}
        toValues={(r) => ({ ...r, startMonth: r.startMonth.slice(0, 7) })} />
    </>
  );
};
