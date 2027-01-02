import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { formatDate } from '../lib/format';
import { localName, type Named } from '../lib/options';
import { Badge, DataTable, ErrorNote } from './ui';

export interface PlanRow { date: string; type: 'WORK' | 'OFF' | 'HOLIDAY'; shift?: Omit<Named, 'name'> & { name: string | null; startTime: string; endTime: string }; holiday?: Named }

/** The next two weeks of one employee's schedule. */
export const SchedulePlan = ({ employeeId }: { employeeId: string }) => {
  const { t } = useTranslation();
  const path = `/schedules/plan/${employeeId}`;
  const { data, error, isLoading } = useQuery({ queryKey: [path], queryFn: () => api.get<PlanRow[]>(path) });
  if (error) return <ErrorNote error={error} />;
  return (
    <div className="card">
      <DataTable rows={data} loading={isLoading} rowKey={(r) => r.date}
        columns={[
          { key: 'day', label: t('shifts.day'), render: (r) => t(`enums.weekday.${new Date(r.date).getUTCDay()}`) },
          { key: 'date', label: t('common.date'), render: (r) => formatDate(r.date) },
          { key: 'shift', label: t('shifts.shift'), render: (r) => (r.type === 'WORK' ? (r.shift!.name ? localName(r.shift as Named) : t('shifts.defaultHours')) : <Badge tone={r.type === 'HOLIDAY' ? 'info' : 'neutral'}>{r.type === 'HOLIDAY' ? localName(r.holiday) : t('shifts.off')}</Badge>) },
          { key: 'hours', label: t('org.hours'), render: (r) => (r.shift ? <bdi dir="ltr">{r.shift.startTime}–{r.shift.endTime}</bdi> : '—') },
        ]} />
    </div>
  );
};
