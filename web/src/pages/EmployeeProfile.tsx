import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { EmployeeAttendance } from '../components/EmployeeAttendance';
import { EntityForm } from '../components/form';
import { LeaveBalances } from '../components/LeaveBalances';
import { EmployeePayslips } from '../components/Payslips';
import { SalaryTab } from '../components/SalaryTab';
import { SchedulePlan } from '../components/SchedulePlan';
import { type TabDef, Tabs } from '../components/Tabs';
import { Badge, Button, DataTable, ErrorNote, Modal, PageHeader, useErrorText, useToast } from '../components/ui';
import { api } from '../lib/api';
import { formatDate, today } from '../lib/format';
import { enumOptions, localName } from '../lib/options';
import { type Employee, STATUS_TONE } from './Employees';

interface Doc { id: string; type: string; fileName: string; createdAt: string }

const Documents = ({ employeeId }: { employeeId: string }) => {
  const { t } = useTranslation();
  const canWrite = useAuth().can('employees.write');
  const client = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [adding, setAdding] = useState(false);
  const path = `/employees/${employeeId}/documents`;
  const { data, error, isLoading } = useQuery({ queryKey: [path], queryFn: () => api.get<Doc[]>(path) });
  const run = (action: Promise<unknown>) => action.then(() => client.invalidateQueries({ queryKey: [path] })).catch((e) => toast(errorText(e), 'bad'));
  return (
    <>
      {canWrite && <div className="section-head"><span /><Button variant="primary" onClick={() => setAdding(true)}><Upload size={16} />{t('employees.upload')}</Button></div>}
      <div className="card">
        {error ? <ErrorNote error={error} /> : (
          <DataTable rows={data} loading={isLoading} rowKey={(d) => d.id}
            columns={[
              { key: 'type', label: t('employees.documentType'), render: (d) => t(`enums.documentType.${d.type}`) },
              { key: 'fileName', label: t('employees.document') },
              { key: 'createdAt', label: t('common.date'), render: (d) => formatDate(d.createdAt) },
            ]}
            actions={(d) => (
              <>
                <Button variant="ghost" aria-label={t('employees.download')} onClick={() => void run(api.download(`${path}/${d.id}`, d.fileName))}><Download size={16} /></Button>
                {canWrite && <Button variant="ghost" aria-label={t('common.delete')} onClick={() => void run(api.delete(`${path}/${d.id}`))}><Trash2 size={16} /></Button>}
              </>
            )} />
        )}
      </div>
      {adding && (
        <Modal title={t('employees.upload')} onClose={() => setAdding(false)}>
          <EntityForm onCancel={() => setAdding(false)}
            fields={[
              { name: 'type', label: t('employees.documentType'), type: 'select', required: true, wide: true, options: enumOptions('documentType', ['NATIONAL_ID', 'QUALIFICATION', 'CONTRACT', 'OTHER']) },
              { name: 'file', label: t('employees.document'), type: 'file', required: true, wide: true, hint: t('employees.fileHint') },
            ]}
            onSubmit={async (v) => {
              const form = new FormData();
              form.set('type', String(v.type));
              form.set('file', v.file as File);
              await api.post(path, form);
              setAdding(false);
              await client.invalidateQueries({ queryKey: [path] });
            }} />
        </Modal>
      )}
    </>
  );
};

const Details = ({ e }: { e: Employee }) => {
  const { t } = useTranslation();
  const rows: [string, string][] = [
    [t('employees.nationalId'), e.nationalId], [t('employees.hireDate'), formatDate(e.hireDate)],
    [t('org.branch'), localName(e.branch)], [t('org.department'), localName(e.department)],
    [t('org.position'), localName(e.position)], [t('org.grade'), localName(e.grade)],
    [t('employees.manager'), localName(e.manager)], [t('employees.deviceUserId'), e.deviceUserId ?? '—'],
    [t('employees.phone'), e.phone ?? '—'], [t('auth.email'), e.email ?? '—'], [t('employees.address'), e.address ?? '—'],
    ...(e.terminationDate ? [[t('employees.endDate'), formatDate(e.terminationDate)] as [string, string]] : []),
  ];
  return <dl className="card pad details">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd><bdi>{v}</bdi></dd></div>)}</dl>;
};

/** Tabs that other features add to the employee profile. */
export const useProfileTabs = (e: Employee): TabDef[] => {
  const { t } = useTranslation();
  const { can } = useAuth();
  return [
    { id: 'details', label: t('employees.details'), content: () => <Details e={e} /> },
    { id: 'attendance', label: t('attendance.title'), content: () => <EmployeeAttendance employeeId={e.id} /> },
    { id: 'leave', label: t('leaves.balance'), content: () => <LeaveBalances employeeId={e.id} /> },
    { id: 'schedule', label: t('shifts.schedule'), content: () => <SchedulePlan employeeId={e.id} /> },
    ...(can('payroll.manage') ? [{ id: 'salary', label: t('payroll.salary'), content: () => <SalaryTab employeeId={e.id} /> }] : []),
    ...(can('payslips.read') ? [{ id: 'payslips', label: t('payroll.payslips'), content: () => <EmployeePayslips employeeId={e.id} /> }] : []),
    { id: 'documents', label: t('employees.documents'), content: () => <Documents employeeId={e.id} /> },
  ];
};

const Profile = ({ e }: { e: Employee }) => {
  const { t } = useTranslation();
  const { can } = useAuth();
  const client = useQueryClient();
  const toast = useToast();
  const tabs = useProfileTabs(e);
  const [ending, setEnding] = useState(false);
  return (
    <>
      <PageHeader title={localName(e)}>
        <Badge tone={STATUS_TONE[e.status]}>{t(`enums.employeeStatus.${e.status}`)}</Badge>
        <Badge>{e.code}</Badge>
        {can('employees.write') && e.status !== 'TERMINATED' && <Button onClick={() => setEnding(true)}>{t('employees.terminate')}</Button>}
      </PageHeader>
      <Tabs label={localName(e)} tabs={tabs} />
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
      {data && <Profile e={data} />}
    </>
  );
}
