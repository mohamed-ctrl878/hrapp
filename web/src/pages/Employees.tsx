import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { CrudPage } from '../components/CrudPage';
import { type Papers, PapersBadge } from '../components/Documents';
import type { FieldDef } from '../components/form';
import { Avatar, type Photo } from '../components/Photo';
import { DocumentTypes, PapersTable } from '../components/PapersTable';
import { Tabs } from '../components/Tabs';
import { Badge, PageHeader, type Tone } from '../components/ui';
import { formatDate } from '../lib/format';
import { branchSource, departmentSource, employeeSource, enumOptions, listSource, localName, type Named } from '../lib/options';

export interface Employee extends Named {
  code: string; nationalId: string; hireDate: string; terminationDate: string | null; status: string; phone: string | null; email: string | null; address: string | null; deviceUserId: string | null;
  branchId: string; branch: Named; department: Named | null; position: Named | null; grade: Named | null; manager: Named | null; papers: Papers; photo: Photo | null;
}
export const STATUS_TONE: Record<string, Tone> = { ACTIVE: 'good', SUSPENDED: 'warn', ON_LEAVE: 'info', TERMINATED: 'neutral' };

export const useEmployeeFields = (): FieldDef[] => {
  const { t } = useTranslation();
  return [
    { name: 'name', label: t('common.name'), required: true },
    { name: 'nameEn', label: t('org.nameEn') },
    { name: 'nationalId', label: t('employees.nationalId'), required: true },
    { name: 'code', label: t('employees.code'), hint: t('employees.codeHint') },
    { name: 'hireDate', label: t('employees.hireDate'), type: 'date', required: true },
    { name: 'status', label: t('common.status'), type: 'select', required: true, options: enumOptions('employeeStatus', ['ACTIVE', 'SUSPENDED', 'ON_LEAVE']) },
    { name: 'branchId', label: t('org.branch'), type: 'select', required: true, source: branchSource, clears: ['departmentId'] },
    { name: 'departmentId', label: t('org.department'), type: 'select', source: departmentSource },
    { name: 'positionId', label: t('org.position'), type: 'select', source: listSource('/positions') },
    { name: 'gradeId', label: t('org.grade'), type: 'select', source: listSource('/grades') },
    { name: 'managerId', label: t('employees.manager'), type: 'select', source: employeeSource },
    { name: 'deviceUserId', label: t('employees.deviceUserId'), hint: t('employees.deviceHint') },
    { name: 'phone', label: t('employees.phone') },
    { name: 'email', label: t('auth.email'), type: 'email' },
    { name: 'address', label: t('employees.address'), wide: true },
  ];
};

const EmployeeList = () => {
  const { t } = useTranslation();
  const { can } = useAuth();
  const fields = useEmployeeFields();
  return (
    <CrudPage<Employee> embedded title={t('employees.title')} path="/employees" addLabel={t('employees.add')} searchable canWrite={can('employees.write')} fields={fields} defaults={{ status: 'ACTIVE' }}
      filters={[
        { name: 'branchId', label: t('org.branch'), type: 'select', source: branchSource, clears: ['departmentId'] },
        { name: 'departmentId', label: t('org.department'), type: 'select', source: departmentSource },
        { name: 'status', label: t('common.status'), type: 'select', options: enumOptions('employeeStatus', ['ACTIVE', 'SUSPENDED', 'ON_LEAVE', 'TERMINATED']) },
      ]}
      columns={[
        { key: 'code', label: t('employees.code') },
        { key: 'name', label: t('common.name'), render: (e) => <Link className="with-avatar" to={`/employees/${e.id}`}><Avatar employee={e} />{localName(e)}</Link> },
        { key: 'branch', label: t('org.branch'), render: (e) => localName(e.branch) },
        { key: 'department', label: t('org.department'), render: (e) => localName(e.department) },
        { key: 'position', label: t('org.position'), render: (e) => localName(e.position) },
        { key: 'hireDate', label: t('employees.hireDate'), render: (e) => formatDate(e.hireDate) },
        { key: 'papers', label: t('papers.state'), render: (e) => <PapersBadge papers={e.papers} /> },
        { key: 'status', label: t('common.status'), render: (e) => <Badge tone={STATUS_TONE[e.status]}>{t(`enums.employeeStatus.${e.status}`)}</Badge> },
      ]} />
  );
};

export default function Employees() {
  const { t } = useTranslation();
  const { can } = useAuth();
  return (
    <>
      <PageHeader title={t('employees.title')} />
      <Tabs label={t('employees.title')} tabs={[
        { id: 'list', label: t('employees.all'), content: () => <EmployeeList /> },
        { id: 'papers', label: t('papers.title'), content: () => <PapersTable /> },
        ...(can('documents.configure') ? [{ id: 'types', label: t('papers.types'), content: () => <DocumentTypes /> }] : []),
      ]} />
    </>
  );
}
