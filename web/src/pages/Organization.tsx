import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { CrudPage } from '../components/CrudPage';
import { Tabs } from '../components/Tabs';
import { Badge, PageHeader } from '../components/ui';
import { formatMoney } from '../lib/format';
import { branchSource, enumOptions, localName, type Named } from '../lib/options';

interface Branch extends Named { code: string; location: string | null; workStart: string; workEnd: string; offDays: number[]; isActive: boolean }
interface Department extends Named { branch: Named }
interface Grade extends Named { level: number; minSalary?: string | null; maxSalary?: string | null }
export const WEEKDAYS = ['6', '0', '1', '2', '3', '4', '5'];

const Branches = () => {
  const { t } = useTranslation();
  const canWrite = useAuth().can('org.write');
  return (
    <CrudPage<Branch> embedded title={t('org.branches')} path="/branches" searchable canWrite={canWrite} canDelete={canWrite} nameOf={localName}
      columns={[
        { key: 'code', label: t('org.code') },
        { key: 'name', label: t('common.name'), render: localName },
        { key: 'location', label: t('org.location') },
        { key: 'workStart', label: t('org.hours'), render: (b) => <bdi dir="ltr">{b.workStart}–{b.workEnd}</bdi> },
        { key: 'offDays', label: t('org.offDays'), render: (b) => b.offDays.map((d) => t(`enums.weekday.${d}`)).join('، ') || '—' },
        { key: 'isActive', label: t('common.status'), render: (b) => <Badge tone={b.isActive ? 'good' : 'neutral'}>{t(b.isActive ? 'common.active' : 'common.inactive')}</Badge> },
      ]}
      defaults={{ timezone: 'Africa/Cairo', workStart: '09:00', workEnd: '17:00', offDays: ['5', '6'], isActive: true }}
      toValues={(b) => ({ ...b, offDays: b.offDays.map(String) })}
      toBody={(v) => ({ ...v, offDays: (v.offDays as string[]).map(Number) })}
      fields={[
        { name: 'code', label: t('org.code'), required: true },
        { name: 'name', label: t('common.name'), required: true },
        { name: 'nameEn', label: t('org.nameEn') },
        { name: 'location', label: t('org.location') },
        { name: 'workStart', label: t('org.workStart'), type: 'time', required: true },
        { name: 'workEnd', label: t('org.workEnd'), type: 'time', required: true },
        { name: 'timezone', label: t('org.timezone'), required: true },
        { name: 'offDays', label: t('org.offDays'), type: 'multiselect', options: enumOptions('weekday', WEEKDAYS) },
        { name: 'isActive', label: t('common.active'), type: 'checkbox' },
      ]} />
  );
};

const Departments = () => {
  const { t } = useTranslation();
  const canWrite = useAuth().can('org.write');
  const branch = { name: 'branchId', label: t('org.branch'), type: 'select' as const, source: branchSource };
  return (
    <CrudPage<Department> embedded title={t('org.departments')} path="/departments" searchable canWrite={canWrite} canDelete={canWrite} nameOf={localName} filters={[branch]}
      columns={[{ key: 'name', label: t('common.name'), render: localName }, { key: 'branch', label: t('org.branch'), render: (d) => localName(d.branch) }]}
      fields={[{ ...branch, required: true, wide: true }, { name: 'name', label: t('common.name'), required: true }, { name: 'nameEn', label: t('org.nameEn') }]} />
  );
};

const Positions = () => {
  const { t } = useTranslation();
  const canWrite = useAuth().can('org.write');
  return (
    <CrudPage<Named> embedded title={t('org.positions')} path="/positions" searchable canWrite={canWrite} canDelete={canWrite} nameOf={localName}
      columns={[{ key: 'name', label: t('common.name'), render: localName }, { key: 'description', label: t('org.description') }]}
      fields={[{ name: 'name', label: t('common.name'), required: true }, { name: 'nameEn', label: t('org.nameEn') }, { name: 'description', label: t('org.description'), type: 'textarea' }]} />
  );
};

const Grades = () => {
  const { t } = useTranslation();
  const { can } = useAuth();
  return (
    <CrudPage<Grade> embedded title={t('org.grades')} path="/grades" canWrite={can('org.write')} canDelete={can('org.write')} nameOf={localName}
      columns={[
        { key: 'level', label: t('org.level'), numeric: true },
        { key: 'name', label: t('common.name'), render: localName },
        ...(can('payroll.manage') ? [
          { key: 'minSalary', label: t('org.minSalary'), numeric: true, render: (g: Grade) => formatMoney(g.minSalary) },
          { key: 'maxSalary', label: t('org.maxSalary'), numeric: true, render: (g: Grade) => formatMoney(g.maxSalary) },
        ] : []),
      ]}
      fields={[
        { name: 'name', label: t('common.name'), required: true }, { name: 'nameEn', label: t('org.nameEn') },
        { name: 'level', label: t('org.level'), type: 'number', required: true, min: 1, step: '1', wide: true },
        { name: 'minSalary', label: t('org.minSalary'), type: 'number', min: 0 }, { name: 'maxSalary', label: t('org.maxSalary'), type: 'number', min: 0 },
      ]} />
  );
};

export default function Organization() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t('org.title')} />
      <Tabs label={t('org.title')} tabs={[
        { id: 'branches', label: t('org.branches'), content: () => <Branches /> },
        { id: 'departments', label: t('org.departments'), content: () => <Departments /> },
        { id: 'positions', label: t('org.positions'), content: () => <Positions /> },
        { id: 'grades', label: t('org.grades'), content: () => <Grades /> },
      ]} />
    </>
  );
}
