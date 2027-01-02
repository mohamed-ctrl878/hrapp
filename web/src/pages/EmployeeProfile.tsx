import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Documents } from '../components/Documents';
import { EmployeeAttendance } from '../components/EmployeeAttendance';
import { EmployeeOverview } from '../components/EmployeeOverview';
import { EntityForm } from '../components/form';
import { LeaveBalances } from '../components/LeaveBalances';
import { EmployeePayslips } from '../components/Payslips';
import { ProfilePhoto } from '../components/Photo';
import { SalaryTab } from '../components/SalaryTab';
import { SchedulePlan } from '../components/SchedulePlan';
import { type TabDef, Tabs } from '../components/Tabs';
import { Badge, Button, ErrorNote, Modal, PageHeader, useToast } from '../components/ui';
import { api } from '../lib/api';
import { today } from '../lib/format';
import { localName } from '../lib/options';
import { AuditLog } from './Audit';
import { type Employee, STATUS_TONE, useEmployeeFields } from './Employees';
import { LeaveList, PermissionList } from './Leaves';
import { Advances, PenaltyList } from './Penalties';

/** Tabs that other features add to the employee profile. */
export const useProfileTabs = (e: Employee): TabDef[] => {
  const { t } = useTranslation();
  const { can } = useAuth();
  return [
    { id: 'overview', label: t('profile.overview'), content: () => <EmployeeOverview e={e} /> },
    { id: 'attendance', label: t('attendance.title'), content: () => <EmployeeAttendance employeeId={e.id} /> },
    { id: 'documents', label: t('papers.state'), content: () => <Documents employeeId={e.id} papers={e.papers} /> },
    ...(can('penalties.read') ? [{ id: 'penalties', label: t('penalties.penalties'), content: () => <PenaltyList employeeId={e.id} /> }] : []),
    {
      id: 'leave', label: t('leaves.title'), content: () => (
        <>
          <div className="section-head"><h2>{t('leaves.balance')}</h2></div>
          <LeaveBalances employeeId={e.id} />
          <div className="spaced"><LeaveList employeeId={e.id} /></div>
          <div className="spaced"><PermissionList employeeId={e.id} /></div>
        </>
      ),
    },
    { id: 'schedule', label: t('shifts.schedule'), content: () => <SchedulePlan employeeId={e.id} /> },
    ...(can('payroll.manage') ? [{ id: 'salary', label: t('payroll.salary'), content: () => <SalaryTab employeeId={e.id} /> }, { id: 'advances', label: t('penalties.advances'), content: () => <Advances employeeId={e.id} /> }] : []),
    ...(can('payslips.read') ? [{ id: 'payslips', label: t('payroll.payslips'), content: () => <EmployeePayslips employeeId={e.id} /> }] : []),
    ...(can('audit.read') ? [{ id: 'changes', label: t('profile.changes'), content: () => <AuditLog entityId={e.id} /> }] : []),
  ];
};

const Profile = ({ e }: { e: Employee }) => {
  const { t } = useTranslation();
  const { can } = useAuth();
  const client = useQueryClient();
  const toast = useToast();
  const tabs = useProfileTabs(e);
  const fields = useEmployeeFields();
  const [editing, setEditing] = useState(false);
  const [ending, setEnding] = useState(false);
  return (
    <>
      <PageHeader title={localName(e)} icon={<ProfilePhoto employee={e} />}>
        <Badge tone={STATUS_TONE[e.status]}>{t(`enums.employeeStatus.${e.status}`)}</Badge>
        <Badge>{e.code}</Badge>
        {can('employees.write') && e.status !== 'TERMINATED' && <Button onClick={() => setEditing(true)}><Pencil size={16} />{t('common.edit')}</Button>}
        {can('employees.write') && e.status !== 'TERMINATED' && <Button onClick={() => setEnding(true)}>{t('employees.terminate')}</Button>}
      </PageHeader>
      <Tabs label={localName(e)} tabs={tabs} />
      {editing && (
        <Modal title={t('common.edit')} onClose={() => setEditing(false)}>
          <EntityForm initial={{ ...e }} fields={fields} onCancel={() => setEditing(false)}
            onSubmit={async (v) => {
              await api.put(`/employees/${e.id}`, v);
              setEditing(false);
              toast(t('common.saved'));
              await client.invalidateQueries();
            }} />
        </Modal>
      )}
      {ending && (
        <Modal title={t('employees.terminate')} onClose={() => setEnding(false)}>
          <p>{t('employees.terminateBody')}</p>
          <EntityForm submitLabel={t('employees.terminate')} initial={{ date: today() }} onCancel={() => setEnding(false)}
            fields={[{ name: 'date', label: t('employees.endDate'), type: 'date', required: true, wide: true }]}
            onSubmit={async (v) => {
              await api.delete(`/employees/${e.id}`, v);
              setEnding(false);
              toast(t('employees.terminated'));
              await client.invalidateQueries();
            }} />
        </Modal>
      )}
    </>
  );
};

/** One employee. Without an id in the URL, the signed-in employee's own record. */
export default function EmployeeProfile() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { id } = useParams();
  const path = `/employees/${id ?? user!.employeeId}`;
  const { data, error } = useQuery({ queryKey: [path], queryFn: () => api.get<Employee>(path) });
  return (
    <>
      {id && <p className="back"><Link to="/employees">{t('employees.back')}</Link></p>}
      {error && <ErrorNote error={error} />}
      {data && <Profile key={data.id} e={data} />}
    </>
  );
}
