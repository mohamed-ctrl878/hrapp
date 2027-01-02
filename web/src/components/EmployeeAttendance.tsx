import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { formatMinutes, formatNumber, today } from '../lib/format';
import { type AttendanceDay, useAttendanceColumns } from './AttendanceTable';
import { FilterBar } from './CrudPage';
import { DataTable, ErrorNote } from './ui';

export interface AttendanceSummary { totals: Totals; days: AttendanceDay[] }
interface Totals { days: Record<string, number>; workedMinutes: number; lateMinutes: number; overtimeMinutes: number }

export const Stat = ({ label, value, tone }: { label: string; value: string; tone?: string }) => (
  <div className={`stat ${tone ? `stat-${tone}` : ''}`}><span>{label}</span><strong>{value}</strong></div>
);

/** One employee's month: totals, then each day. */
export const EmployeeAttendance = ({ employeeId }: { employeeId: string }) => {
  const { t } = useTranslation();
  const columns = useAttendanceColumns(false);
  const [range, setRange] = useState<Record<string, string>>({ from: `${today().slice(0, 7)}-01`, to: today() });
  const path = `/employees/${employeeId}/attendance?from=${range.from}&to=${range.to}`;
  const { data, error, isLoading } = useQuery({ queryKey: [path], queryFn: () => api.get<AttendanceSummary>(path), enabled: Boolean(range.from && range.to) });
  return (
    <>
      <div className="filters">
        <FilterBar values={range} onChange={setRange} fields={[{ name: 'from', label: t('common.from'), type: 'date' }, { name: 'to', label: t('common.to'), type: 'date' }]} />
      </div>
      {error && <ErrorNote error={error} />}
      {data && (
        <div className="stats">
          <Stat label={t('attendance.worked')} value={formatMinutes(data.totals.workedMinutes)} />
          <Stat label={t('attendance.absentDays')} value={formatNumber(data.totals.days.ABSENT ?? 0)} />
          <Stat label={t('attendance.late')} value={formatMinutes(data.totals.lateMinutes)} />
          <Stat label={t('attendance.overtime')} value={formatMinutes(data.totals.overtimeMinutes)} />
        </div>
      )}
      <div className="card"><DataTable columns={columns} rows={data?.days} loading={isLoading} rowKey={(d) => d.id} /></div>
    </>
  );
};
