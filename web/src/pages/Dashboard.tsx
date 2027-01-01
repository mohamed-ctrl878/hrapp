import { useQuery } from '@tanstack/react-query';
import { CalendarOff, CircleCheck, Clock, ClockAlert, Gavel, type LucideIcon, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { BarList, ChartCard, PercentColumns } from '../components/Charts';
import { FilterBar } from '../components/CrudPage';
import { Stat } from '../components/EmployeeAttendance';
import { DataTable, ErrorNote, PageHeader } from '../components/ui';
import { api, query } from '../lib/api';
import { clockError, formatDate, formatDateTime, formatDay, formatNumber, formatPercent, formatTime } from '../lib/format';
import { branchSource, localName, type Named } from '../lib/options';

interface Counts { employees: number; present: number; late: number; absent: number; onLeave: number; attendanceRate: number | null }
interface Group extends Counts { id: string | null; name: string | null; nameEn: string | null; branch?: Omit<Named, 'id'> | null }
interface Data {
  date: string; updatedAt: string; totals: Counts; branches: Group[]; departments: Group[];
  trend: { date: string; present: number; absent: number; attendanceRate: number | null }[];
  alerts: { offlineDevices: (Named & { lastSeenAt: string | null; branch: Named })[]; wrongClocks: (Named & { clockOffsetMinutes: number; branch: Named })[]; pendingLeaves: number; pendingPermissions: number; pendingPenalties: number };
}
const MAX_BARS = 8;

const Alerts = ({ alerts }: { alerts: Data['alerts'] }) => {
  const { t } = useTranslation();
  const { can } = useAuth();
  const waiting: { key: 'pendingLeaves' | 'pendingPermissions' | 'pendingPenalties'; to: string; icon: LucideIcon }[] = [
    { key: 'pendingLeaves', to: '/leaves', icon: CalendarOff }, { key: 'pendingPermissions', to: '/leaves?tab=permissions', icon: Clock }, { key: 'pendingPenalties', to: '/penalties', icon: Gavel },
  ];
  const open = waiting.filter((w) => alerts[w.key] > 0);
  const devices = [
    ...alerts.wrongClocks.map((d) => {
      const { key, time } = clockError(d.clockOffsetMinutes);
      return { id: `clock-${d.id}`, icon: ClockAlert, title: t('dashboard.wrongClock', { name: d.name, branch: localName(d.branch) }), detail: t(key, { time }) };
    }),
    ...alerts.offlineDevices.map((d) => ({
      id: d.id, icon: WifiOff, title: t('dashboard.offline', { name: d.name, branch: localName(d.branch) }),
      detail: d.lastSeenAt ? t('dashboard.lastSeen', { time: formatDateTime(d.lastSeenAt) }) : t('dashboard.neverSeen'),
    })),
  ];
  return (
    <section className="card alerts" aria-label={t('dashboard.alerts')}>
      <h2>{t('dashboard.alerts')}</h2>
      {open.length + devices.length === 0 && <p className="muted alert-row"><CircleCheck size={18} />{t('dashboard.allClear')}</p>}
      {devices.map(({ id, icon: Icon, title, detail }) => {
        const text = <><Icon size={18} /><span>{title}<small>{detail}</small></span></>;
        return can('devices.read') ? <Link key={id} className="alert-row alert-bad" to="/devices">{text}</Link> : <p key={id} className="alert-row alert-bad">{text}</p>;
      })}
      {open.map(({ key, to, icon: Icon }) => <Link key={key} className="alert-row" to={to}><Icon size={18} /><span>{t(`dashboard.${key}`)}</span><strong>{formatNumber(alerts[key])}</strong></Link>)}
    </section>
  );
};

export default function Dashboard() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [filters, setFilters] = useState<Record<string, string>>({});
  const path = `/dashboard/kpis${query(filters)}`;
  const { data, error } = useQuery({ queryKey: [path], queryFn: () => api.get<Data>(path), refetchInterval: 30_000 });

  const severalBranches = (data?.branches.length ?? 0) > 1;
  const nameOf = (g: Group) =>
    g.name ? localName({ id: '', name: g.name, nameEn: g.nameEn }) + (g.branch && severalBranches ? ` · ${localName({ id: '', ...g.branch })}` : '') : t('dashboard.noDepartment');
  const tip = (c: { present: number; absent: number; attendanceRate: number | null }) =>
    c.attendanceRate === null ? t('dashboard.noWork') : `${formatPercent(c.attendanceRate)} · ${t('dashboard.presentShort')} ${formatNumber(c.present)} · ${t('dashboard.absentShort')} ${formatNumber(c.absent)}`;

  const groupCard = (title: string, groups: Group[]) => {
    const rows = groups.slice(0, groups.length > MAX_BARS ? MAX_BARS - 1 : MAX_BARS).map((g) => ({ id: g.id ?? 'none', label: nameOf(g), value: g.employees, tip: `${formatNumber(g.employees)} · ${tip(g)}` }));
    const rest = groups.slice(rows.length).reduce((n, g) => n + g.employees, 0);
    if (rest) rows.push({ id: 'other', label: t('dashboard.other'), value: rest, tip: formatNumber(rest) });
    return (
      <ChartCard title={title} chart={<BarList rows={rows} />}
        table={<DataTable rows={groups} rowKey={(g) => g.id ?? 'none'} columns={[
          { key: 'name', label: t('common.name'), render: nameOf },
          { key: 'employees', label: t('dashboard.headcount'), numeric: true, render: (g) => formatNumber(g.employees) },
          { key: 'present', label: t('dashboard.presentShort'), numeric: true, render: (g) => formatNumber(g.present) },
          { key: 'late', label: t('dashboard.lateShort'), numeric: true, render: (g) => formatNumber(g.late) },
          { key: 'absent', label: t('dashboard.absentShort'), numeric: true, render: (g) => formatNumber(g.absent) },
          { key: 'rate', label: t('dashboard.rate'), numeric: true, render: (g) => formatPercent(g.attendanceRate) },
        ]} />} />
    );
  };

  return (
    <>
      <PageHeader title={t('dashboard.title')}>
        {data && <span className="muted">{formatDate(data.date)} · {t('dashboard.updated', { time: formatTime(data.updatedAt) })}</span>}
      </PageHeader>
      {user!.permissions['dashboard.read'] === 'all' && <div className="filters"><FilterBar values={filters} onChange={setFilters} fields={[{ name: 'branchId', label: t('org.branch'), type: 'select', source: branchSource }]} /></div>}
      {error && <ErrorNote error={error} />}
      {!data && !error && <p className="muted">{t('common.loading')}</p>}
      {data && (
        <>
          <div className="stats">
            <Stat label={t('dashboard.employees')} value={formatNumber(data.totals.employees)} />
            <Stat label={t('dashboard.present')} value={formatNumber(data.totals.present)} />
            <Stat label={t('dashboard.absent')} value={formatNumber(data.totals.absent)} />
            <Stat label={t('dashboard.late')} value={formatNumber(data.totals.late)} />
            <Stat label={t('dashboard.onLeave')} value={formatNumber(data.totals.onLeave)} />
            <Stat label={t('dashboard.rate')} value={formatPercent(data.totals.attendanceRate)} />
          </div>
          <div className="dash-grid">
            <ChartCard title={t('dashboard.trend')}
              chart={<PercentColumns rows={data.trend.map((d) => ({ id: d.date, label: formatDay(d.date), value: d.attendanceRate, tip: `${formatDate(d.date)} · ${tip(d)}` }))} />}
              table={<DataTable rows={data.trend} rowKey={(d) => d.date} columns={[
                { key: 'date', label: t('common.date'), render: (d) => formatDate(d.date) },
                { key: 'present', label: t('dashboard.presentShort'), numeric: true, render: (d) => formatNumber(d.present) },
                { key: 'absent', label: t('dashboard.absentShort'), numeric: true, render: (d) => formatNumber(d.absent) },
                { key: 'rate', label: t('dashboard.rate'), numeric: true, render: (d) => formatPercent(d.attendanceRate) },
              ]} />} />
            <Alerts alerts={data.alerts} />
            {severalBranches && groupCard(t('dashboard.byBranch'), data.branches)}
            {groupCard(t('dashboard.byDepartment'), data.departments)}
          </div>
        </>
      )}
    </>
  );
}
