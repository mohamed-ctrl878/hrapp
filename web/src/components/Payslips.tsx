import { useQuery } from '@tanstack/react-query';
import { FileText, Printer } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { formatMoney, formatMonth } from '../lib/format';
import { localName, type Named } from '../lib/options';
import { EmployeeLink } from './EmployeeLink';
import { Button, DataTable, ErrorNote, Modal, useErrorText, useToast } from './ui';

interface Line { kind: string; amount: number; quantity?: number; label?: string; labelEn?: string | null }
export interface Payslip {
  id: string; earnings: string; deductions: string; net: string; shortfall: string; lines: Line[]; run: { month: string };
  employee: Named & { code: string; position: Named | null; department: Named | null }; branch: Named;
}
const EARNINGS = ['BASE', 'ALLOWANCE', 'INCENTIVE', 'OVERTIME'];
const IN_MINUTES = ['OVERTIME', 'LATENESS'];

export const PayslipModal = ({ payslip: p, onClose }: { payslip: Payslip; onClose: () => void }) => {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const errorText = useErrorText();
  const name = (l: Line) => {
    const label = l.label ? localName({ id: '', name: l.label, nameEn: l.labelEn }) : t(`enums.payLine.${l.kind}`);
    const quantity = l.quantity && ` (${t(IN_MINUTES.includes(l.kind) ? 'payroll.minutes' : 'payroll.days', { count: l.quantity })})`;
    return <>{l.kind === 'PENALTY' && `${t('enums.payLine.PENALTY')}: `}{label}{quantity}</>;
  };
  const section = (title: string, lines: Line[], total: string) => (
    <table className="payslip-table">
      <thead><tr><th>{title}</th><th className="num">{t('payroll.amount')}</th></tr></thead>
      <tbody>{lines.map((l, i) => <tr key={i}><td>{name(l)}</td><td className="num">{formatMoney(l.amount)}</td></tr>)}</tbody>
      <tfoot><tr><th>{title}</th><th className="num">{formatMoney(total)}</th></tr></tfoot>
    </table>
  );
  return (
    <Modal wide title={`${t('payroll.payslip')} · ${formatMonth(p.run.month)}`} onClose={onClose}>
      <p><strong><EmployeeLink employee={p.employee} /></strong> · {p.employee.code} · {localName(p.branch)}{p.employee.position && ` · ${localName(p.employee.position)}`}</p>
      <div className="payslip">
        {section(t('payroll.earnings'), p.lines.filter((l) => EARNINGS.includes(l.kind)), p.earnings)}
        {section(t('payroll.deductions'), p.lines.filter((l) => !EARNINGS.includes(l.kind)), p.deductions)}
      </div>
      <div className="payslip-net"><span>{t('payroll.net')}</span><strong>{formatMoney(p.net)}</strong></div>
      {Number(p.shortfall) > 0 && <p className="muted">{t('payroll.shortfall')}: {formatMoney(p.shortfall)}</p>}
      <div className="form-actions no-print"><Button onClick={() => void api.download(`/reports/payslip/${p.id}?lang=${i18n.language}`, `payslip-${p.employee.code}-${p.run.month.slice(0, 7)}.pdf`).catch((e) => toast(errorText(e), 'bad'))}><FileText size={16} />PDF</Button><Button onClick={() => window.print()}><Printer size={16} />{t('payroll.print')}</Button></div>
    </Modal>
  );
};

export const usePayslipColumns = (withEmployee: boolean) => {
  const { t } = useTranslation();
  return [
    ...(withEmployee ? [
      { key: 'employee', label: t('employees.employee'), render: (p: Payslip) => <EmployeeLink employee={p.employee} /> },
      { key: 'branch', label: t('org.branch'), render: (p: Payslip) => localName(p.branch) },
    ] : [{ key: 'month', label: t('payroll.month'), render: (p: Payslip) => formatMonth(p.run.month) }]),
    { key: 'earnings', label: t('payroll.earnings'), numeric: true, render: (p: Payslip) => formatMoney(p.earnings) },
    { key: 'deductions', label: t('payroll.deductions'), numeric: true, render: (p: Payslip) => formatMoney(p.deductions) },
    { key: 'net', label: t('payroll.net'), numeric: true, render: (p: Payslip) => <strong>{formatMoney(p.net)}</strong> },
  ];
};

export const EmployeePayslips = ({ employeeId }: { employeeId: string }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState<Payslip | null>(null);
  const columns = usePayslipColumns(false);
  const path = `/payroll/payslips/${employeeId}`;
  const { data, error, isLoading } = useQuery({ queryKey: [path], queryFn: () => api.get<Payslip[]>(path) });
  if (error) return <ErrorNote error={error} />;
  return (
    <div className="card">
      <DataTable columns={columns} rows={data} loading={isLoading} rowKey={(p) => p.id} actions={(p) => <Button onClick={() => setOpen(p)}>{t('payroll.open')}</Button>} />
      {open && <PayslipModal payslip={open} onClose={() => setOpen(null)} />}
    </div>
  );
};

