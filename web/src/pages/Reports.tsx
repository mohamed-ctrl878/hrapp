import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, FileText, Mail, Printer } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { FilterBar } from '../components/CrudPage';
import { REQUEST_STATUSES } from '../components/Decision';
import { EmployeeLink } from '../components/EmployeeLink';
import { EmailReports } from '../components/EmailReports';
import type { FieldDef } from '../components/form';
import { Tabs } from '../components/Tabs';
import { Button, ErrorNote, PageHeader, useErrorText, useToast } from '../components/ui';
import { api, query } from '../lib/api';
import { formatDate, formatMinutes, formatMoney, formatNumber, formatPercent, today } from '../lib/format';
import { branchSource, employeeSource, enumOptions } from '../lib/options';

type Cell = string | number | null;
interface Column { key: string; label: string; type: 'text' | 'date' | 'number' | 'money' | 'minutes' | 'percent' }
interface Report { title: string; subtitle: string; columns: Column[]; rows: Record<string, Cell>[]; totals: Record<string, number> | null; total: number }

const show = (value: Cell | undefined, type: Column['type']) => {
  if (value === null || value === undefined || value === '') return '—';
  if (type === 'date') return formatDate(String(value));
  if (type === 'money') return formatMoney(value);
  if (type === 'minutes') return formatMinutes(Number(value));
  if (type === 'percent') return formatPercent(Number(value));
  return type === 'number' ? formatNumber(value) : <bdi>{value}</bdi>;
};
/** Keeps dates in order inside Arabic text, where 2026-01-31 would otherwise read 31-01-2026. */
const isolateNumbers = (s: string) => s.split(/(\d[\d-]*\d)/).map((part, i) => (i % 2 ? <bdi key={i} dir="ltr">{part}</bdi> : part));
const isNumeric = (c: Column) => c.type !== 'text' && c.type !== 'date';

const ReportView = ({ name, fields, initial, onEmail }: { name: string; fields: FieldDef[]; initial: Record<string, string>; onEmail?: (name: string, filters: Record<string, string>) => void }) => {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const errorText = useErrorText();
  const [filters, setFilters] = useState(initial);
  const [busy, setBusy] = useState(false);
  const ready = fields.every((f) => !f.required || filters[f.name]);
  const params = { ...filters, lang: i18n.language };
  const path = `/reports/${name}${query(params)}`;
  const { data, error } = useQuery({ queryKey: [path], queryFn: () => api.get<Report>(path), enabled: ready, placeholderData: keepPreviousData });

  const save = async (format: 'xlsx' | 'pdf') => {
    setBusy(true);
    toast(t('reports.preparing'));
    try {
      const period = filters.month ?? `${filters.from}_${filters.to}`;
      await api.download(`/reports/${name}${query({ ...params, format })}`, `${name}-${period}.${format}`);
    } catch (e) {
      toast(errorText(e), 'bad');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="filters no-print">
        <FilterBar fields={fields} values={filters} onChange={setFilters} />
        <div className="page-actions filter-actions">
          <Button disabled={busy || !ready} onClick={() => void save('xlsx')}><FileSpreadsheet size={16} />{t('reports.excel')}</Button>
          <Button disabled={busy || !ready} onClick={() => void save('pdf')}><FileText size={16} />{t('reports.pdf')}</Button>
          {onEmail && <Button onClick={() => onEmail(name, filters)}><Mail size={16} />{t('reports.email')}</Button>}
          <Button disabled={!data} onClick={() => window.print()}><Printer size={16} />{t('reports.print')}</Button>
        </div>
      </div>
      {error && <ErrorNote error={error} />}
      {!ready && <p className="muted">{t('reports.choose')}</p>}
      {ready && !data && !error && <p className="muted">{t('common.loading')}</p>}
      {ready && data && !error && (
        <section className="card" aria-label={data.title}>
          <div className="report-head"><h2>{data.title}</h2><p className="muted">{isolateNumbers(data.subtitle)}</p></div>
          {data.rows.length === 0 ? <p className="empty">{t('common.empty')}</p> : (
            <div className="table-wrap">
              <table className="report-table">
                <thead><tr>{data.columns.map((c) => <th key={c.key} className={isNumeric(c) ? 'num' : undefined}>{c.label}</th>)}</tr></thead>
                <tbody>{data.rows.map((r, i) => <tr key={i}>{data.columns.map((c) => <td key={c.key} className={isNumeric(c) ? 'num' : undefined}>{c.key === 'name' && r.employeeId ? <EmployeeLink employee={{ id: String(r.employeeId), name: String(r.name) }} /> : show(r[c.key], c.type)}</td>)}</tr>)}</tbody>
                {data.totals && <tfoot><tr>{data.columns.map((c, i) => <th key={c.key} className={isNumeric(c) ? 'num' : undefined}>{i === 0 ? t('reports.total') : c.key in data.totals! ? show(data.totals![c.key], c.type) : ''}</th>)}</tr></tfoot>}
              </table>
            </div>
          )}
          <p className="muted report-foot">{data.total > data.rows.length ? t('reports.preview', { shown: formatNumber(data.rows.length), total: formatNumber(data.total) }) : t('reports.rows', { total: formatNumber(data.total) })}</p>
        </section>
      )}
    </>
  );
};

export default function Reports() {
  const { t } = useTranslation();
  const { user, can } = useAuth();
  const scope = user!.permissions['reports.read'];
  const month = today().slice(0, 7);
  // The month most recently paid.
  const lastMonth = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5) - 2, 1)).toISOString().slice(0, 7);
  const period: FieldDef[] = [{ name: 'from', label: t('common.from'), type: 'date', required: true }, { name: 'to', label: t('common.to'), type: 'date', required: true }];
  const branch: FieldDef = { name: 'branchId', label: t('org.branch'), type: 'select', source: branchSource };
  const who: FieldDef[] = scope === 'self' ? [] : [...(scope === 'all' ? [branch] : []), { name: 'employeeId', label: t('employees.employee'), type: 'select', source: employeeSource }];
  const status: FieldDef = { name: 'status', label: t('common.status'), type: 'select', options: enumOptions('requestStatus', REQUEST_STATUSES) };
  const groupBy: FieldDef = { name: 'groupBy', label: t('reports.groupBy'), type: 'select', required: true, options: ['day', 'employee', ...(scope === 'all' ? ['branch'] : [])].map((value) => ({ value, label: t(`reports.${value}`) })) };
  const initial = { from: `${month}-01`, to: today() };
  const [emailing, setEmailing] = useState<{ name: string; filters: Record<string, string> }>();
  const onEmail = can('reports.email') ? (name: string, filters: Record<string, string>) => setEmailing({ name, filters }) : undefined;
  const names = ['attendance', 'lateness', 'leaves', 'penalties', ...(can('payroll.manage') ? ['payroll'] : [])];
  return (
    <>
      <PageHeader title={t('reports.title')} />
      <Tabs label={t('reports.title')} tabs={[
        { id: 'attendance', label: t('reports.attendance'), content: () => <ReportView onEmail={onEmail} name="attendance" initial={{ ...initial, groupBy: 'day' }} fields={[...period, groupBy, ...who]} /> },
        { id: 'lateness', label: t('reports.lateness'), content: () => <ReportView onEmail={onEmail} name="lateness" initial={initial} fields={[...period, ...who]} /> },
        { id: 'leaves', label: t('reports.leaves'), content: () => <ReportView onEmail={onEmail} name="leaves" initial={initial} fields={[...period, ...who, status]} /> },
        { id: 'penalties', label: t('reports.penalties'), content: () => <ReportView onEmail={onEmail} name="penalties" initial={initial} fields={[...period, ...who, ...(scope === 'self' ? [] : [status])]} /> },
        ...(can('payroll.manage') ? [{ id: 'payroll', label: t('reports.payroll'), content: () => <ReportView onEmail={onEmail} name="payroll" initial={{ month: lastMonth }} fields={[{ name: 'month', label: t('payroll.month'), type: 'month', required: true }, branch]} /> }] : []),
      ]} />
      {emailing && (
        <EmailReports names={names} initial={{ ...initial, groupBy: 'day', month: lastMonth, ...emailing.filters, reports: [emailing.name] }} fields={{ period, groupBy, who, status }} onClose={() => setEmailing(undefined)} />
      )}
    </>
  );
}
