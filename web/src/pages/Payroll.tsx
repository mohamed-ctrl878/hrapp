import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { CrudPage } from '../components/CrudPage';
import { Badge, type Tone } from '../components/ui';
import { formatMoney, formatMonth, formatNumber, today } from '../lib/format';

export interface Run { id: string; month: string; status: string; totals: { employees: number; earnings: string; deductions: string; net: string } }
const TONE: Record<string, Tone> = { DRAFT: 'neutral', PROCESSED: 'warn', LOCKED: 'good' };
export const RunStatus = ({ status }: { status: string }) => {
  const { t } = useTranslation();
  return <Badge tone={TONE[status]}>{t(`enums.payrollStatus.${status}`)}</Badge>;
};

export default function Payroll() {
  const { t } = useTranslation();
  return (
    <CrudPage<Run> title={t('payroll.title')} path="/payroll/runs" canWrite canEdit={false} addLabel={t('payroll.newRun')} defaults={{ month: today().slice(0, 7) }}
      columns={[
        { key: 'month', label: t('payroll.month'), render: (r) => <Link to={`/payroll/${r.id}`}>{formatMonth(r.month)}</Link> },
        { key: 'status', label: t('common.status'), render: (r) => <RunStatus status={r.status} /> },
        { key: 'employees', label: t('payroll.employees'), numeric: true, render: (r) => formatNumber(r.totals.employees) },
        { key: 'earnings', label: t('payroll.earnings'), numeric: true, render: (r) => formatMoney(r.totals.earnings) },
        { key: 'deductions', label: t('payroll.deductions'), numeric: true, render: (r) => formatMoney(r.totals.deductions) },
        { key: 'net', label: t('payroll.net'), numeric: true, render: (r) => <strong>{formatMoney(r.totals.net)}</strong> },
      ]}
      fields={[{ name: 'month', label: t('payroll.month'), type: 'month', required: true, wide: true }]} />
  );
}
