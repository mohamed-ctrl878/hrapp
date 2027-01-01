import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Calculator, Lock } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CrudPage } from '../components/CrudPage';
import { Stat } from '../components/EmployeeAttendance';
import { type Payslip, PayslipModal, usePayslipColumns } from '../components/Payslips';
import { Button, ErrorNote, Modal, PageHeader, useErrorText, useToast } from '../components/ui';
import { api } from '../lib/api';
import { formatMoney, formatMonth, formatNumber } from '../lib/format';
import { branchSource, localName, type Named } from '../lib/options';
import { type Run, RunStatus } from './Payroll';

export default function PayrollRun() {
  const { t } = useTranslation();
  const { id } = useParams();
  const client = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const errorText = useErrorText();
  const columns = usePayslipColumns(true);
  const [open, setOpen] = useState<Payslip | null>(null);
  const [confirm, setConfirm] = useState<'lock' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState<(Named & { code: string })[]>([]);
  const path = `/payroll/runs/${id}`;
  const { data: run, error } = useQuery({ queryKey: [path], queryFn: () => api.get<Run>(path) });
  if (error) return <ErrorNote error={error} />;
  if (!run) return <p className="muted">{t('common.loading')}</p>;

  const act = async (work: () => Promise<unknown>, message: string) => {
    setBusy(true);
    try {
      await work();
      toast(message);
      await client.invalidateQueries();
    } catch (e) {
      toast(errorText(e), 'bad');
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };
  const calculate = () => act(async () => setMissing((await api.post<{ withoutSalary: typeof missing }>(`${path}/process`)).withoutSalary), t('payroll.processed'));
  const isOpen = run.status !== 'LOCKED';
  return (
    <>
      <p className="back"><Link to="/payroll">{t('payroll.back')}</Link></p>
      <PageHeader title={`${t('payroll.title')} · ${formatMonth(run.month)}`}>
        <RunStatus status={run.status} />
        {isOpen && <Button onClick={() => setConfirm('delete')}>{t('common.delete')}</Button>}
        {isOpen && <Button variant={run.status === 'DRAFT' ? 'primary' : 'default'} disabled={busy} onClick={() => void calculate()}><Calculator size={16} />{t(run.status === 'DRAFT' ? 'payroll.process' : 'payroll.reprocess')}</Button>}
        {run.status === 'PROCESSED' && <Button variant="primary" disabled={busy} onClick={() => setConfirm('lock')}><Lock size={16} />{t('payroll.lock')}</Button>}
      </PageHeader>
      {missing.length > 0 && (
        <div className="notice">{t('payroll.withoutSalary')} {missing.map((e, i) => <span key={e.id}>{i > 0 && '، '}<Link to={`/employees/${e.id}?tab=salary`}>{localName(e)}</Link></span>)}</div>
      )}
      <div className="stats">
        <Stat label={t('payroll.employees')} value={formatNumber(run.totals.employees)} />
        <Stat label={t('payroll.earnings')} value={formatMoney(run.totals.earnings)} />
        <Stat label={t('payroll.deductions')} value={formatMoney(run.totals.deductions)} />
        <Stat label={t('payroll.net')} value={formatMoney(run.totals.net)} />
      </div>
      <CrudPage<Payslip> embedded title={t('payroll.payslips')} path={`${path}/payslips`} searchable columns={columns}
        filters={[{ name: 'branchId', label: t('org.branch'), type: 'select', source: branchSource }]}
        rowActions={(p) => <Button onClick={() => setOpen(p)}>{t('payroll.open')}</Button>} />
      {open && <PayslipModal payslip={open} onClose={() => setOpen(null)} />}
      {confirm === 'lock' && (
        <Modal title={t('payroll.lock')} onClose={() => setConfirm(null)}>
          <p>{t('payroll.lockBody')}</p>
          <div className="form-actions"><Button variant="primary" disabled={busy} onClick={() => void act(() => api.post(`${path}/lock`), t('payroll.locked'))}>{t('payroll.lock')}</Button><Button onClick={() => setConfirm(null)}>{t('common.cancel')}</Button></div>
        </Modal>
      )}
      {confirm === 'delete' && (
        <Modal title={t('common.confirmDelete')} onClose={() => setConfirm(null)}>
          <p>{t('common.confirmDeleteBody', { name: formatMonth(run.month) })}</p>
          <div className="form-actions"><Button variant="danger" disabled={busy} onClick={() => void act(async () => { await api.delete(path); await navigate('/payroll'); }, t('common.deleted'))}>{t('common.delete')}</Button><Button onClick={() => setConfirm(null)}>{t('common.cancel')}</Button></div>
        </Modal>
      )}
    </>
  );
}
