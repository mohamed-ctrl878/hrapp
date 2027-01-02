import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { CrudPage } from '../components/CrudPage';
import { EmployeeLink } from '../components/EmployeeLink';
import { EntityForm } from '../components/form';
import { Tabs } from '../components/Tabs';
import { Button, Modal, PageHeader, useToast } from '../components/ui';
import { api } from '../lib/api';
import { formatDate, formatNumber, today } from '../lib/format';
import { branchSource, employeeSource, enumOptions, listSource, localName, type Named } from '../lib/options';
import { WEEKDAYS } from './Organization';

interface Shift extends Named { startTime: string; endTime: string; graceMinutes: number; breakMinutes: number; branch: Named | null }
interface Holiday extends Named { startDate: string; endDate: string; branch: Named | null }
interface Assignment {
  id: string; startDate: string; endDate: string | null; offDays: number[]; employee: (Named & { code: string }) | null; department: (Named & { branch: Named }) | null;
  steps: { id: string; days: number; shift: Shift | null }[];
}
export const Hours = ({ s }: { s: { startTime: string; endTime: string } }) => <bdi dir="ltr">{s.startTime}–{s.endTime}</bdi>;

const useBranchField = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const own = user!.permissions['shifts.write'] === 'branch';
  return { field: { name: 'branchId', label: t('org.branch'), type: 'select' as const, source: branchSource, required: own, wide: true, hint: own ? undefined : t('shifts.allBranches') }, own, branchId: user!.branchId };
};

const ShiftList = () => {
  const { t } = useTranslation();
  const canWrite = useAuth().can('shifts.write');
  const branch = useBranchField();
  return (
    <CrudPage<Shift> embedded title={t('shifts.shifts')} path="/shifts" canWrite={canWrite} canDelete={canWrite} nameOf={localName} defaults={{ graceMinutes: 15, breakMinutes: 60, branchId: branch.own ? branch.branchId : null }}
      columns={[
        { key: 'name', label: t('common.name'), render: localName },
        { key: 'startTime', label: t('org.hours'), render: (s) => <Hours s={s} /> },
        { key: 'graceMinutes', label: t('shifts.grace'), numeric: true, render: (s) => formatNumber(s.graceMinutes) },
        { key: 'breakMinutes', label: t('shifts.break'), numeric: true, render: (s) => formatNumber(s.breakMinutes) },
        { key: 'branch', label: t('org.branch'), render: (s) => (s.branch ? localName(s.branch) : t('shifts.allBranches')) },
      ]}
      fields={[
        { name: 'name', label: t('common.name'), required: true }, { name: 'nameEn', label: t('org.nameEn') },
        { name: 'startTime', label: t('shifts.start'), type: 'time', required: true }, { name: 'endTime', label: t('shifts.end'), type: 'time', required: true },
        { name: 'graceMinutes', label: t('shifts.grace'), type: 'number', required: true, min: 0, step: '1' }, { name: 'breakMinutes', label: t('shifts.break'), type: 'number', required: true, min: 0, step: '1' },
        branch.field,
      ]} />
  );
};

const AssignForm = ({ onDone }: { onDone: () => void }) => {
  const { t } = useTranslation();
  const client = useQueryClient();
  const toast = useToast();
  const [steps, setSteps] = useState([{ shiftId: '', days: 7 }]);
  const { data: shifts } = useQuery({ queryKey: ['options', '/shifts?pageSize=100'], queryFn: () => api.get<Shift[]>('/shifts?pageSize=100') });
  const change = (i: number, patch: Partial<(typeof steps)[number]>) => setSteps((l) => l.map((s, n) => (n === i ? { ...s, ...patch } : s)));
  return (
    <EntityForm initial={{ target: 'employee', startDate: today(), offDays: ['5', '6'] }} onCancel={onDone} submitLabel={t('shifts.assign')}
      fields={[
        { name: 'target', label: t('shifts.target'), type: 'select', required: true, options: [{ value: 'employee', label: t('shifts.toEmployee') }, { value: 'department', label: t('shifts.toDepartment') }] },
        { name: 'employeeId', label: t('employees.employee'), type: 'select', required: true, source: employeeSource, visible: (v) => v.target === 'employee' },
        { name: 'departmentId', label: t('org.department'), type: 'select', required: true, source: listSource('/departments'), visible: (v) => v.target === 'department' },
        { name: 'startDate', label: t('shifts.fromDate'), type: 'date', required: true },
        { name: 'endDate', label: t('shifts.toDate'), type: 'date', hint: t('shifts.open') },
        { name: 'offDays', label: t('org.offDays'), type: 'multiselect', options: enumOptions('weekday', WEEKDAYS) },
      ]}
      onSubmit={async ({ target: _, ...v }) => {
        await api.post('/schedules/assign', { ...v, offDays: (v.offDays as string[]).map(Number), steps: steps.map((s) => ({ shiftId: s.shiftId || null, days: Number(s.days) })) });
        toast(t('common.saved'));
        await client.invalidateQueries();
        onDone();
      }}>
      <fieldset className="steps">
        <legend>{t('shifts.pattern')}</legend>
        <small className="muted">{t('shifts.patternHint')}</small>
        {steps.map((s, i) => (
          <div key={i} className="step">
            <select aria-label={`${t('shifts.shift')} ${i + 1}`} value={s.shiftId} onChange={(e) => change(i, { shiftId: e.target.value })}>
              <option value="">{t('shifts.rest')}</option>
              {shifts?.map((x) => <option key={x.id} value={x.id}>{localName(x)} ({x.startTime}–{x.endTime})</option>)}
            </select>
            <input aria-label={`${t('shifts.days')} ${i + 1}`} type="number" min={1} max={366} required value={s.days} onChange={(e) => change(i, { days: Number(e.target.value) })} />
            <span>{t('shifts.days')}</span>
            {steps.length > 1 && <Button variant="ghost" aria-label={t('common.delete')} onClick={() => setSteps((l) => l.filter((_x, n) => n !== i))}><X size={16} /></Button>}
          </div>
        ))}
        <Button onClick={() => setSteps((l) => [...l, { shiftId: '', days: 7 }])}><Plus size={16} />{t('shifts.addStep')}</Button>
      </fieldset>
    </EntityForm>
  );
};

const Assignments = () => {
  const { t } = useTranslation();
  const canWrite = useAuth().can('shifts.write');
  const [adding, setAdding] = useState(false);
  return (
    <>
      <CrudPage<Assignment> embedded title={t('shifts.assignments')} path="/schedules" canDelete={canWrite} nameOf={(a) => localName(a.employee ?? a.department)}
        headerActions={canWrite && <Button variant="primary" onClick={() => setAdding(true)}><Plus size={16} />{t('shifts.assign')}</Button>}
        columns={[
          { key: 'target', label: t('shifts.target'), render: (a) => (a.employee ? <><EmployeeLink employee={a.employee} tab="schedule" /> · {a.employee.code}</> : `${localName(a.department)} (${localName(a.department?.branch)})`) },
          { key: 'steps', label: t('shifts.pattern'), render: (a) => a.steps.map((s) => `${s.shift ? localName(s.shift) : t('shifts.rest')}${a.steps.length > 1 ? ` × ${formatNumber(s.days)}` : ''}`).join(' ← ') },
          { key: 'offDays', label: t('org.offDays'), render: (a) => a.offDays.map((d) => t(`enums.weekday.${d}`)).join('، ') || '—' },
          { key: 'startDate', label: t('shifts.fromDate'), render: (a) => formatDate(a.startDate) },
          { key: 'endDate', label: t('shifts.toDate'), render: (a) => (a.endDate ? formatDate(a.endDate) : t('shifts.open')) },
        ]} />
      {adding && <Modal title={t('shifts.assign')} onClose={() => setAdding(false)}><AssignForm onDone={() => setAdding(false)} /></Modal>}
    </>
  );
};

const Holidays = () => {
  const { t } = useTranslation();
  const canWrite = useAuth().can('shifts.write');
  const branch = useBranchField();
  return (
    <CrudPage<Holiday> embedded title={t('shifts.holidays')} path="/holidays" canWrite={canWrite} canDelete={canWrite} nameOf={localName} defaults={{ branchId: branch.own ? branch.branchId : null }}
      columns={[
        { key: 'name', label: t('shifts.holidayName'), render: localName },
        { key: 'startDate', label: t('common.from'), render: (h) => formatDate(h.startDate) },
        { key: 'endDate', label: t('common.to'), render: (h) => formatDate(h.endDate) },
        { key: 'branch', label: t('org.branch'), render: (h) => (h.branch ? localName(h.branch) : t('shifts.allBranches')) },
      ]}
      fields={[
        { name: 'name', label: t('common.name'), required: true }, { name: 'nameEn', label: t('org.nameEn') },
        { name: 'startDate', label: t('common.from'), type: 'date', required: true }, { name: 'endDate', label: t('common.to'), type: 'date', required: true },
        branch.field,
      ]} />
  );
};

export default function Shifts() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t('shifts.title')} />
      <Tabs label={t('shifts.title')} tabs={[
        { id: 'shifts', label: t('shifts.shifts'), content: () => <ShiftList /> },
        { id: 'assignments', label: t('shifts.assignments'), content: () => <Assignments /> },
        { id: 'holidays', label: t('shifts.holidays'), content: () => <Holidays /> },
      ]} />
    </>
  );
}
