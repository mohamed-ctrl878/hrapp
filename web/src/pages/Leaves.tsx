import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { CrudPage } from '../components/CrudPage';
import { DecisionButtons, REQUEST_STATUSES, RequestStatus } from '../components/Decision';
import { EmployeeLink } from '../components/EmployeeLink';
import type { FieldDef, Values } from '../components/form';
import { Tabs } from '../components/Tabs';
import { Badge, PageHeader } from '../components/ui';
import { formatDate, formatNumber, today } from '../lib/format';
import { branchSource, employeeSource, enumOptions, listSource, localName, type Named } from '../lib/options';

interface Request { id: string; status: string; reason: string | null; employee: Named & { branch: Named } }
interface Leave extends Request { leaveType: Named; startDate: string; endDate: string; days: number }
interface Permission extends Request { date: string; fromTime: string; toTime: string }
interface LeaveType extends Named { annualDays: number | null; isPaid: boolean; isActive: boolean }

/** With an employee, a list shows that person's requests only. */
interface ListProps { employeeId?: string }

const useShared = (employeeId?: string) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const staff = user!.permissions['leaves.read'] !== 'self';
  const forOthers = user!.permissions['leaves.request'] === 'all';
  const employee: FieldDef[] = forOthers && !employeeId ? [{ name: 'employeeId', label: t('employees.employee'), type: 'select', required: true, source: employeeSource, wide: true }] : [];
  const filters: FieldDef[] = [
    { name: 'status', label: t('common.status'), type: 'select', options: enumOptions('requestStatus', REQUEST_STATUSES) },
    ...(staff && !employeeId ? [{ name: 'branchId', label: t('org.branch'), type: 'select' as const, source: branchSource }] : []),
  ];
  const who = staff && !employeeId ? [{ key: 'employee', label: t('employees.employee'), render: (r: Request) => <EmployeeLink employee={r.employee} tab="leave" /> }, { key: 'branch', label: t('org.branch'), render: (r: Request) => localName(r.employee.branch) }] : [];
  const canRequest = Boolean(user!.permissions['leaves.request'] && (forOthers || (user!.employeeId && (!employeeId || employeeId === user!.employeeId))));
  const list = employeeId ? { initialFilters: { employeeId }, toBody: (v: Values) => ({ ...v, employeeId }) } : {};
  return { employee, filters, who, canRequest, list };
};

export const LeaveList = ({ employeeId }: ListProps) => {
  const { t } = useTranslation();
  const { employee, filters, who, canRequest, list } = useShared(employeeId);
  return (
    <CrudPage<Leave> embedded {...list} title={t('leaves.leaves')} path="/leaves" canWrite={canRequest} canEdit={false} addLabel={t('leaves.request')} filters={filters}
      columns={[
        ...who,
        { key: 'leaveType', label: t('leaves.type'), render: (l) => localName(l.leaveType) },
        { key: 'startDate', label: t('common.from'), render: (l) => formatDate(l.startDate) },
        { key: 'endDate', label: t('common.to'), render: (l) => formatDate(l.endDate) },
        { key: 'days', label: t('leaves.days'), numeric: true, render: (l) => formatNumber(l.days) },
        { key: 'reason', label: t('common.reason') },
        { key: 'status', label: t('common.status'), render: (l) => <RequestStatus status={l.status} /> },
      ]}
      fields={[
        ...employee,
        { name: 'leaveTypeId', label: t('leaves.type'), type: 'select', required: true, source: listSource('/leave-types'), wide: true },
        { name: 'startDate', label: t('common.from'), type: 'date', required: true },
        { name: 'endDate', label: t('common.to'), type: 'date', required: true },
        { name: 'reason', label: t('common.reason'), type: 'textarea' },
      ]}
      rowActions={(l) => <DecisionButtons path="/leaves" row={l} permission="leaves.approve" canWithdraw />} />
  );
};

export const PermissionList = ({ employeeId }: ListProps) => {
  const { t } = useTranslation();
  const { employee, filters, who, canRequest, list } = useShared(employeeId);
  return (
    <CrudPage<Permission> embedded {...list} title={t('leaves.permissions')} path="/permissions" canWrite={canRequest} canEdit={false} addLabel={t('leaves.requestPermission')} filters={filters} defaults={{ date: today() }}
      columns={[
        ...who,
        { key: 'date', label: t('common.date'), render: (p) => formatDate(p.date) },
        { key: 'fromTime', label: t('leaves.time'), render: (p) => <bdi dir="ltr">{p.fromTime}–{p.toTime}</bdi> },
        { key: 'reason', label: t('common.reason') },
        { key: 'status', label: t('common.status'), render: (p) => <RequestStatus status={p.status} /> },
      ]}
      fields={[
        ...employee,
        { name: 'date', label: t('common.date'), type: 'date', required: true, wide: true },
        { name: 'fromTime', label: t('common.from'), type: 'time', required: true },
        { name: 'toTime', label: t('common.to'), type: 'time', required: true, hint: t('leaves.permissionHint') },
        { name: 'reason', label: t('common.reason'), type: 'textarea' },
      ]}
      rowActions={(p) => <DecisionButtons path="/permissions" row={p} permission="leaves.approve" canWithdraw />} />
  );
};

const Types = () => {
  const { t } = useTranslation();
  return (
    <CrudPage<LeaveType> embedded title={t('leaves.types')} path="/leave-types" canWrite canDelete nameOf={localName} defaults={{ isPaid: true, isActive: true }}
      columns={[
        { key: 'name', label: t('common.name'), render: localName },
        { key: 'annualDays', label: t('leaves.annualDays'), numeric: true, render: (l) => (l.annualDays === null ? t('leaves.unlimited') : formatNumber(l.annualDays)) },
        { key: 'isPaid', label: t('leaves.paid'), render: (l) => <Badge tone={l.isPaid ? 'good' : 'warn'}>{t(l.isPaid ? 'leaves.paid' : 'leaves.unpaid')}</Badge> },
        { key: 'isActive', label: t('common.status'), render: (l) => t(l.isActive ? 'common.active' : 'common.inactive') },
      ]}
      fields={[
        { name: 'name', label: t('common.name'), required: true }, { name: 'nameEn', label: t('org.nameEn') },
        { name: 'annualDays', label: t('leaves.annualDays'), type: 'number', min: 0, step: '1', hint: t('leaves.annualHint'), wide: true },
        { name: 'isPaid', label: t('leaves.paid'), type: 'checkbox' }, { name: 'isActive', label: t('common.active'), type: 'checkbox' },
      ]} />
  );
};

export default function Leaves() {
  const { t } = useTranslation();
  const { can } = useAuth();
  return (
    <>
      <PageHeader title={t('leaves.title')} />
      <Tabs label={t('leaves.title')} tabs={[
        { id: 'leaves', label: t('leaves.leaves'), content: () => <LeaveList /> },
        { id: 'permissions', label: t('leaves.permissions'), content: () => <PermissionList /> },
        ...(can('leaves.configure') ? [{ id: 'types', label: t('leaves.types'), content: () => <Types /> }] : []),
      ]} />
    </>
  );
}
