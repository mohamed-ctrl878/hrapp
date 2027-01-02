import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { api, fetchEnvelope } from '../lib/api';
import { formatDate, formatMinutes, formatNumber, formatTime, today } from '../lib/format';
import { localName } from '../lib/options';
import type { Employee } from '../pages/Employees';
import { ATTENDANCE_TONE } from './AttendanceTable';
import { PapersBadge } from './Documents';
import { type AttendanceSummary, Stat } from './EmployeeAttendance';
import { EmployeeLink } from './EmployeeLink';
import { type Balance } from './LeaveBalances';
import type { PlanRow } from './SchedulePlan';
import { Badge } from './ui';

type Row = [label: string, value: ReactNode];
const Facts = ({ title, rows }: { title: string; rows: Row[] }) => (
  <section className="card pad">
    <h2>{title}</h2>
    <dl className="details">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{typeof v === 'string' ? <bdi>{v}</bdi> : v}</dd></div>)}</dl>
  </section>
);
const useData = <T,>(path: string, enabled = true) => useQuery({ queryKey: [path], queryFn: () => api.get<T>(path), enabled }).data;

/** The state of one employee at a glance. Each figure leads to the tab with its details. */
export const EmployeeOverview = ({ e }: { e: Employee }) => {
  const { t } = useTranslation();
  const { can } = useAuth();
  const date = today();
  const attendance = useData<AttendanceSummary>(`/employees/${e.id}/attendance?from=${date.slice(0, 7)}-01&to=${date}`);
  const plan = useData<PlanRow[]>(`/schedules/plan/${e.id}`);
  const balances = useData<Balance[]>(`/leave-balances/${e.id}`);
  const penaltyPath = `/penalties?employeeId=${e.id}&status=APPROVED&pageSize=1`;
  const penalties = useQuery({ queryKey: [penaltyPath], queryFn: () => fetchEnvelope<unknown[]>(penaltyPath), enabled: can('penalties.read') }).data;

  const day = attendance?.days.find((d) => d.date.slice(0, 10) === date);
  const next = plan?.find((p) => p.shift);
  const offDays = plan && [...new Set(plan.filter((p) => p.type === 'OFF').map((p) => new Date(p.date).getUTCDay()))].sort();
  const figure = (tab: string, label: string, value?: string) => <Link className="stat-link" to={`?tab=${tab}`}><Stat label={label} value={value ?? '—'} /></Link>;
  return (
    <>
      <h2 className="intro">{t('profile.thisMonth')}</h2>
      <div className="stats">
        {figure('attendance', t('attendance.worked'), attendance && formatMinutes(attendance.totals.workedMinutes))}
        {figure('attendance', t('attendance.absentDays'), attendance && formatNumber(attendance.totals.days.ABSENT ?? 0))}
        {figure('attendance', t('attendance.late'), attendance && formatMinutes(attendance.totals.lateMinutes))}
        {can('penalties.read') && figure('penalties', t('profile.penalties'), penalties && formatNumber(penalties.meta?.total ?? 0))}
        {figure('documents', t('profile.missingPapers'), formatNumber(e.papers.missing.length))}
      </div>
      <div className="stack">
        <Facts title={t('profile.work')} rows={[
          [t('profile.today'), day ? <><Badge tone={ATTENDANCE_TONE[day.status]}>{t(`enums.attendanceStatus.${day.status}`)}</Badge>{day.checkIn && <> <bdi>{formatTime(day.checkIn, day.employee.branch.timezone)}</bdi></>}</> : '—'],
          [t('profile.hours'), next?.shift ? <><bdi dir="ltr">{next.shift.startTime}–{next.shift.endTime}</bdi> ({next.shift.name ? localName({ id: '', name: next.shift.name, nameEn: next.shift.nameEn }) : t('shifts.defaultHours')})</> : '—'],
          [t('org.offDays'), offDays?.map((d) => t(`enums.weekday.${d}`)).join('، ') || '—'],
          [t('org.branch'), localName(e.branch)], [t('org.department'), localName(e.department)],
          [t('org.position'), localName(e.position)], [t('org.grade'), localName(e.grade)],
          [t('employees.manager'), <EmployeeLink key="manager" employee={e.manager} />],
          [t('employees.hireDate'), formatDate(e.hireDate)], [t('employees.deviceUserId'), e.deviceUserId ?? '—'],
          ...(e.terminationDate ? [[t('employees.endDate'), formatDate(e.terminationDate)] as Row] : []),
        ]} />
        <Facts title={t('profile.personal')} rows={[
          [t('employees.nationalId'), e.nationalId], [t('employees.phone'), e.phone ?? '—'], [t('auth.email'), e.email ?? '—'], [t('employees.address'), e.address ?? '—'],
          [t('papers.state'), <PapersBadge key="papers" papers={e.papers} />],
        ]} />
        {balances && balances.length > 0 && <Facts title={t('profile.leaveLeft')} rows={balances.map((b): Row => [localName(b.leaveType), b.remaining === null ? t('leaves.unlimited') : formatNumber(b.remaining)])} />}
      </div>
    </>
  );
};
