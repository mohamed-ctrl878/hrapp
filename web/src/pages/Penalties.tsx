import { Paperclip } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { CrudPage } from '../components/CrudPage';
import { DecisionButtons, REQUEST_STATUSES, RequestStatus } from '../components/Decision';
import { EmployeeLink } from '../components/EmployeeLink';
import { EntityForm, type Values } from '../components/form';
import { type PenaltyEffect, useEffectText } from '../components/penalty-effect';
import { PenaltyRules } from '../components/PenaltyRules';
import { Rewards } from '../components/Rewards';
import { Tabs } from '../components/Tabs';
import { Button, Modal, PageHeader, useErrorText, useToast } from '../components/ui';
import { api } from '../lib/api';
import { formatDate, formatMoney, formatNumber, today } from '../lib/format';
import { branchSource, employeeSource, enumOptions, listSource, localName, type Named } from '../lib/options';

type Method = PenaltyEffect['method'];
interface Penalty { id: string; status: string; date: string; reason: string; method: Method; value: string; trigger?: string | null; minutes?: number | null; occurrence?: number | null; attachmentName: string | null; employee: Named & { branch: Named }; penaltyType: Named }
interface PenaltyType extends Named { method: Method; value: string; isActive: boolean }
interface Advance { id: string; status: string; amount: string; installments: number; startMonth: string; employee: Named & { branch: Named }; schedule: { amount: string; paidAt: string | null }[] }

/** With an employee, a list shows that person's records only, and adds to them. */
interface ListProps { employeeId?: string }
const ofEmployee = (employeeId?: string) => (employeeId ? { initialFilters: { employeeId }, toBody: (v: Values) => ({ ...v, employeeId }) } : {});

export const PenaltyList = ({ employeeId }: ListProps) => {
  const { t } = useTranslation();
  const { user, can } = useAuth();
  const effect = useEffectText();
  const client = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [attaching, setAttaching] = useState<Penalty | null>(null);
  const staff = user!.permissions['penalties.read'] !== 'self';
  const canCreate = can('penalties.create');
  return (
    <>
      <CrudPage<Penalty> embedded {...ofEmployee(employeeId)} title={t('penalties.penalties')} path="/penalties" canWrite={canCreate} canEdit={false} addLabel={t('penalties.add')} defaults={{ date: today() }}
        filters={staff ? [{ name: 'status', label: t('common.status'), type: 'select', options: enumOptions('requestStatus', REQUEST_STATUSES) }, ...(employeeId ? [] : [{ name: 'branchId', label: t('org.branch'), type: 'select' as const, source: branchSource }])] : undefined}
        columns={[
          ...(staff && !employeeId ? [{ key: 'employee', label: t('employees.employee'), render: (p: Penalty) => <EmployeeLink employee={p.employee} tab="penalties" /> }] : []),
          { key: 'date', label: t('common.date'), render: (p) => formatDate(p.date) },
          { key: 'penaltyType', label: t('penalties.type'), render: (p) => localName(p.penaltyType) },
          { key: 'value', label: t('penalties.effect'), render: effect },
          { key: 'reason', label: t('common.reason'), render: (p) => (p.trigger
            ? t(p.minutes ? 'penalties.autoReasonMinutes' : 'penalties.autoReason', { rule: p.reason, trigger: t(`enums.violation.${p.trigger}`), minutes: formatNumber(p.minutes), occurrence: formatNumber(p.occurrence) })
            : p.reason) },
          { key: 'attachmentName', label: t('penalties.attachment'), render: (p) => (p.attachmentName ? <Button variant="ghost" onClick={() => void api.download(`/penalties/${p.id}/attachment`, p.attachmentName!).catch((e) => toast(errorText(e), 'bad'))}><Paperclip size={15} />{p.attachmentName}</Button> : '—') },
          { key: 'status', label: t('common.status'), render: (p) => <RequestStatus status={p.status} /> },
        ]}
        fields={[
          ...(employeeId ? [] : [{ name: 'employeeId', label: t('employees.employee'), type: 'select' as const, required: true, source: employeeSource }]),
          { name: 'penaltyTypeId', label: t('penalties.type'), type: 'select', required: true, source: listSource('/penalty-types') },
          { name: 'date', label: t('common.date'), type: 'date', required: true },
          { name: 'value', label: t('penalties.value'), type: 'number', min: 0, hint: t('penalties.valueHint') },
          { name: 'reason', label: t('common.reason'), type: 'textarea', required: true },
        ]}
        rowActions={staff ? (p) => (
          <>
            {canCreate && p.status === 'PENDING' && <Button variant="ghost" aria-label={t('penalties.attach')} title={t('penalties.attach')} onClick={() => setAttaching(p)}><Paperclip size={16} /></Button>}
            <DecisionButtons path="/penalties" row={p} permission="penalties.approve" />
          </>
        ) : undefined} />
      {attaching && (
        <Modal title={t('penalties.attach')} onClose={() => setAttaching(null)}>
          <EntityForm onCancel={() => setAttaching(null)} fields={[{ name: 'file', label: t('penalties.attachment'), type: 'file', required: true, wide: true, hint: t('employees.fileHint') }]}
            onSubmit={async (v) => {
              const form = new FormData();
              form.set('file', v.file as File);
              await api.post(`/penalties/${attaching.id}/attachment`, form);
              setAttaching(null);
              await client.invalidateQueries({ queryKey: ['/penalties'] });
            }} />
        </Modal>
      )}
    </>
  );
};

const Types = () => {
  const { t } = useTranslation();
  const effect = useEffectText();
  return (
    <CrudPage<PenaltyType> embedded title={t('penalties.types')} path="/penalty-types" canWrite canDelete nameOf={localName} defaults={{ isActive: true, method: 'DAYS' }}
      columns={[
        { key: 'name', label: t('common.name'), render: localName },
        { key: 'method', label: t('penalties.method'), render: (p) => t(`enums.penaltyMethod.${p.method}`) },
        { key: 'value', label: t('penalties.effect'), render: effect },
        { key: 'isActive', label: t('common.status'), render: (p) => t(p.isActive ? 'common.active' : 'common.inactive') },
      ]}
      toBody={(v) => (v.method === 'WARNING' ? { ...v, value: 0 } : v)}
      fields={[
        { name: 'name', label: t('common.name'), required: true }, { name: 'nameEn', label: t('org.nameEn') },
        { name: 'method', label: t('penalties.method'), type: 'select', required: true, options: enumOptions('penaltyMethod', ['WARNING', 'DAYS', 'FIXED']) },
        { name: 'value', label: t('penalties.value'), type: 'number', required: true, min: 0, visible: (v) => v.method !== 'WARNING' },
        { name: 'isActive', label: t('common.active'), type: 'checkbox' },
      ]} />
  );
};

export const Advances = ({ employeeId }: ListProps) => {
  const { t } = useTranslation();
  return (
    <CrudPage<Advance> embedded {...ofEmployee(employeeId)} title={t('penalties.advances')} path="/advances" canWrite canEdit={false} addLabel={t('penalties.addAdvance')} defaults={{ installments: 1, startMonth: today().slice(0, 7) }}
      filters={[{ name: 'status', label: t('common.status'), type: 'select', options: enumOptions('requestStatus', REQUEST_STATUSES) }]}
      columns={[
        ...(employeeId ? [] : [{ key: 'employee', label: t('employees.employee'), render: (a: Advance) => <EmployeeLink employee={a.employee} tab="advances" /> }]),
        { key: 'amount', label: t('penalties.amount'), numeric: true, render: (a) => formatMoney(a.amount) },
        { key: 'installments', label: t('penalties.installments'), numeric: true, render: (a) => formatNumber(a.installments) },
        { key: 'paid', label: t('penalties.paid'), numeric: true, render: (a) => formatMoney(a.schedule.filter((i) => i.paidAt).reduce((n, i) => n + Number(i.amount), 0)) },
        { key: 'startMonth', label: t('penalties.startMonth'), render: (a) => <bdi dir="ltr">{a.startMonth.slice(0, 7)}</bdi> },
        { key: 'status', label: t('common.status'), render: (a) => <RequestStatus status={a.status} /> },
      ]}
      fields={[
        ...(employeeId ? [] : [{ name: 'employeeId', label: t('employees.employee'), type: 'select' as const, required: true, source: employeeSource, wide: true }]),
        { name: 'amount', label: t('penalties.amount'), type: 'number', required: true, min: 0.01 },
        { name: 'installments', label: t('penalties.installments'), type: 'number', required: true, min: 1, step: '1' },
        { name: 'startMonth', label: t('penalties.startMonth'), type: 'month', required: true },
        { name: 'reason', label: t('common.reason') },
      ]}
      rowActions={(a) => <DecisionButtons path="/advances" row={a} permission="payroll.manage" />} />
  );
};

export default function Penalties() {
  const { t } = useTranslation();
  const { can } = useAuth();
  const payroll = can('payroll.manage');
  return (
    <>
      <PageHeader title={t(payroll ? 'penalties.title' : 'penalties.mine')} />
      {payroll ? (
        <Tabs label={t('penalties.title')} tabs={[
          { id: 'penalties', label: t('penalties.penalties'), content: () => <PenaltyList /> },
          { id: 'advances', label: t('penalties.advances'), content: () => <Advances /> },
          { id: 'rules', label: t('rules.title'), content: () => <PenaltyRules /> },
          { id: 'rewards', label: t('rewards.title'), content: () => <Rewards /> },
          { id: 'types', label: t('penalties.types'), content: () => <Types /> },
        ]} />
      ) : <PenaltyList />}
    </>
  );
}
