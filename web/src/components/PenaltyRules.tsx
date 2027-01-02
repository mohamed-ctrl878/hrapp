import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FlaskConical, Play } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { formatDate, formatMoney, formatNumber, today } from '../lib/format';
import { branchSource, departmentSource, enumOptions, localName, type Named } from '../lib/options';
import { CrudPage } from './CrudPage';
import { EmployeeLink } from './EmployeeLink';
import type { Values } from './form';
import { type PenaltyEffect, useEffectText } from './penalty-effect';
import { Badge, Button, DataTable, ErrorNote, Modal, useErrorText, useToast } from './ui';

interface Rule extends Named {
  trigger: string; minMinutes: number; branchId: string | null; departmentId: string | null; period: string; autoApprove: boolean; replacesTime: boolean; startDate: string; isActive: boolean;
  branch: Named | null; department: Named | null; steps: { penaltyTypeId: string; penaltyType: Named & PenaltyEffect }[];
}
type Hit = PenaltyEffect & { employee: Named & { code: string }; date: string; minutes: number; occurrence: number; penaltyType: Named };

const STEPS = ['step1', 'step2', 'step3', 'step4', 'step5', 'step6'] as const;
const isTimed = (trigger: unknown) => trigger === 'LATE' || trigger === 'EARLY_LEAVE';

const Preview = ({ rule, onClose }: { rule: Rule; onClose: () => void }) => {
  const { t } = useTranslation();
  const effect = useEffectText();
  const [month, setMonth] = useState(today().slice(0, 7));
  const { data, error, isLoading } = useQuery({ queryKey: ['rule-preview', rule.id, month], queryFn: () => api.get<Hit[]>(`/penalty-rules/${rule.id}/preview?month=${month}`), enabled: Boolean(month) });
  const sum = (method: string) => (data ?? []).filter((h) => h.method === method).reduce((n, h) => n + Number(h.value), 0);
  return (
    <Modal wide title={`${t('rules.preview')}: ${rule.name}`} onClose={onClose}>
      <p className="muted">{t('rules.previewIntro')}</p>
      <div className="filters">
        <label className="filter"><span>{t('payroll.month')}</span><input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
      </div>
      {error ? <ErrorNote error={error} /> : (
        <>
          {data && <p><strong>{t('rules.summary', { count: data.length, employees: new Set(data.map((h) => h.employee.id)).size, days: formatNumber(sum('DAYS'), sum('DAYS') % 1 ? 2 : 0), amount: formatMoney(sum('FIXED')) })}</strong></p>}
          <DataTable<Hit> rows={data} loading={isLoading} rowKey={(h) => h.employee.id + h.date}
            columns={[
              { key: 'employee', label: t('employees.employee'), render: (h) => <EmployeeLink employee={h.employee} tab="attendance" /> },
              { key: 'date', label: t('common.date'), render: (h) => formatDate(h.date) },
              ...(isTimed(rule.trigger) ? [{ key: 'minutes', label: t('rules.minutes'), numeric: true, render: (h: Hit) => formatNumber(h.minutes) }] : []),
              { key: 'occurrence', label: t('rules.occurrence'), numeric: true, render: (h) => formatNumber(h.occurrence) },
              { key: 'penaltyType', label: t('penalties.type'), render: (h) => localName(h.penaltyType) },
              { key: 'value', label: t('penalties.effect'), render: effect },
            ]} />
        </>
      )}
    </Modal>
  );
};

/** The list of rules that turn attendance violations into penalties. */
export const PenaltyRules = () => {
  const { t } = useTranslation();
  const effect = useEffectText();
  const toast = useToast();
  const errorText = useErrorText();
  const client = useQueryClient();
  const [trying, setTrying] = useState<Rule | null>(null);
  const [applying, setApplying] = useState(false);
  const typeSource = { path: '/penalty-types?pageSize=100', label: (p: Named & PenaltyEffect) => `${localName(p)} (${effect(p)})` };

  const apply = async () => {
    setApplying(true);
    try {
      toast(t('rules.applied', await api.post<Record<string, number>>('/penalty-rules/apply')));
      await client.invalidateQueries();
    } catch (e) {
      toast(errorText(e), 'bad');
    }
    setApplying(false);
  };

  return (
    <>
      <p className="muted intro">{t('rules.intro')}</p>
      <CrudPage<Rule> embedded title={t('rules.title')} path="/penalty-rules" canWrite canDelete addLabel={t('rules.add')} nameOf={(r) => r.name}
        defaults={{ trigger: 'LATE', minMinutes: 15, period: 'MONTH', startDate: today(), isActive: true }}
        headerActions={<Button disabled={applying} onClick={() => void apply()}><Play size={16} />{t('rules.apply')}</Button>}
        columns={[
          { key: 'name', label: t('common.name') },
          { key: 'trigger', label: t('rules.trigger'), render: (r) => `${t(`enums.violation.${r.trigger}`)}${isTimed(r.trigger) ? ` ${t('rules.from', { minutes: formatNumber(r.minMinutes) })}` : ''}` },
          { key: 'scope', label: t('rules.scope'), render: (r) => [r.branch, r.department].filter(Boolean).map(localName).join(' · ') || t('rules.everyone') },
          { key: 'steps', label: t('rules.steps'), render: (r) => <ol className="plain-list">{r.steps.map((s, i) => <li key={i}>{localName(s.penaltyType)} ({effect(s.penaltyType)})</li>)}</ol> },
          { key: 'replacesTime', label: t('rules.time'), render: (r) => t(r.replacesTime ? 'rules.penaltyOnly' : 'rules.penaltyAndTime') },
          { key: 'autoApprove', label: t('rules.approval'), render: (r) => t(r.autoApprove ? 'rules.auto' : 'rules.manual') },
          { key: 'isActive', label: t('common.status'), render: (r) => <Badge tone={r.isActive ? 'good' : 'neutral'}>{t(r.isActive ? 'common.active' : 'common.inactive')}</Badge> },
        ]}
        fields={[
          { name: 'name', label: t('common.name'), required: true, wide: true },
          { name: 'trigger', label: t('rules.trigger'), type: 'select', required: true, options: enumOptions('violation', ['LATE', 'EARLY_LEAVE', 'ABSENCE', 'MISSING_CHECK_OUT']) },
          { name: 'minMinutes', label: t('rules.minMinutes'), type: 'number', required: true, min: 1, step: '1', visible: (v) => isTimed(v.trigger) },
          { name: 'branchId', label: t('org.branch'), type: 'select', source: branchSource, clears: ['departmentId'], hint: t('rules.branchHint') },
          { name: 'departmentId', label: t('org.department'), type: 'select', source: departmentSource },
          // The next step appears once the one before it is chosen.
          ...STEPS.map((name, i) => ({
            name, label: t(`rules.${name}`), type: 'select' as const, source: typeSource, required: i === 0, hint: i === 0 ? t('rules.stepHint') : undefined,
            visible: (v: Values) => STEPS.slice(0, i).every((s) => Boolean(v[s])),
          })),
          { name: 'period', label: t('rules.period'), type: 'select', required: true, options: enumOptions('repeatPeriod', ['MONTH', 'YEAR']) },
          // Chosen on purpose: either default would surprise someone on payday.
          { name: 'time', label: t('rules.time'), type: 'select', required: true, wide: true, visible: (v) => v.trigger !== 'MISSING_CHECK_OUT', options: [{ value: 'penalty', label: t('rules.penaltyOnlyLong') }, { value: 'both', label: t('rules.penaltyAndTimeLong') }] },
          { name: 'startDate', label: t('rules.startDate'), type: 'date', required: true, hint: t('rules.startHint') },
          { name: 'autoApprove', label: t('rules.autoApprove'), type: 'checkbox' },
          { name: 'isActive', label: t('common.active'), type: 'checkbox' },
        ]}
        toValues={(r) => ({ ...r, time: r.replacesTime ? 'penalty' : 'both', ...Object.fromEntries(r.steps.map((s, i) => [STEPS[i], s.penaltyTypeId])) })}
        toBody={({ time, step1, step2, step3, step4, step5, step6, ...v }) => ({ ...v, replacesTime: time === 'penalty', steps: [step1, step2, step3, step4, step5, step6].filter(Boolean) })}
        rowActions={(r) => <Button variant="ghost" aria-label={t('rules.preview')} title={t('rules.preview')} onClick={() => setTrying(r)}><FlaskConical size={16} /></Button>} />
      {trying && <Preview rule={trying} onClose={() => setTrying(null)} />}
    </>
  );
};
