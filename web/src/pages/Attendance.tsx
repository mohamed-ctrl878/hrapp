import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, ListChecks, Plus, RefreshCw, Trash2, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { ATTENDANCE_STATUSES, type AttendanceDay, useAttendanceColumns } from '../components/AttendanceTable';
import { CrudPage } from '../components/CrudPage';
import { EntityForm } from '../components/form';
import { Badge, Button, DataTable, ErrorNote, Modal, useErrorText, useToast } from '../components/ui';
import { api } from '../lib/api';
import { formatDateTime, today } from '../lib/format';
import { branchSource, employeeSource, enumOptions, localName } from '../lib/options';

interface Punch { id: string; timestamp: string; source: string; reason: string | null; excludedAt: string | null; excludeReason: string | null }

const Punches = ({ day, onClose }: { day: AttendanceDay; onClose: () => void }) => {
  const { t } = useTranslation();
  const canWrite = useAuth().can('attendance.write');
  const client = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [excluding, setExcluding] = useState<Punch | null>(null);
  const act = (request: Promise<unknown>) => void request.then(() => client.invalidateQueries()).catch((e) => toast(errorText(e), 'bad'));
  const path = `/attendance/punches?employeeId=${day.employee.id}&date=${day.date.slice(0, 10)}`;
  const { data, error, isLoading } = useQuery({ queryKey: [path], queryFn: () => api.get<Punch[]>(path) });
  if (excluding) {
    return (
      <Modal title={`${t('attendance.exclude')} · ${formatDateTime(excluding.timestamp, day.employee.branch.timezone)}`} onClose={() => setExcluding(null)}>
        <p className="muted">{t('attendance.excludeHint')}</p>
        <EntityForm submitLabel={t('attendance.exclude')} onCancel={() => setExcluding(null)}
          fields={[{ name: 'reason', label: t('common.reason'), type: 'textarea', required: true, wide: true }]}
          onSubmit={async (v) => { await api.post(`/attendance/punches/${excluding.id}/exclude`, v); setExcluding(null); await client.invalidateQueries(); }} />
      </Modal>
    );
  }
  return (
    <Modal wide title={`${t('attendance.punches')} · ${localName(day.employee)}`} onClose={onClose}>
      {error ? <ErrorNote error={error} /> : (
        <DataTable rows={data} loading={isLoading} rowKey={(p) => p.id}
          columns={[
            { key: 'timestamp', label: t('audit.when'), render: (p) => formatDateTime(p.timestamp, day.employee.branch.timezone) },
            { key: 'source', label: t('attendance.source'), render: (p) => t(`enums.punchSource.${p.source}`) },
            { key: 'excludedAt', label: t('common.status'), render: (p) => <Badge tone={p.excludedAt ? 'bad' : 'good'}>{t(p.excludedAt ? 'attendance.excluded' : 'attendance.counted')}</Badge> },
            { key: 'reason', label: t('common.reason'), render: (p) => (p.excludeReason === 'DEVICE_CLOCK' ? t('attendance.clockReason') : (p.excludeReason ?? p.reason ?? '—')) },
          ]}
          actions={canWrite ? (p) => (p.excludedAt
            ? <Button variant="ghost" aria-label={t('attendance.restore')} title={t('attendance.restore')} onClick={() => act(api.post(`/attendance/punches/${p.id}/restore`))}><Undo2 size={16} /></Button>
            : p.source === 'MANUAL'
              ? <Button variant="ghost" aria-label={t('common.delete')} title={t('common.delete')} onClick={() => act(api.delete(`/attendance/punches/${p.id}`))}><Trash2 size={16} /></Button>
              : <Button variant="ghost" aria-label={t('attendance.exclude')} title={t('attendance.exclude')} onClick={() => setExcluding(p)}><Ban size={16} /></Button>
          ) : undefined} />
      )}
    </Modal>
  );
};

export default function Attendance() {
  const { t } = useTranslation();
  const canWrite = useAuth().can('attendance.write');
  const client = useQueryClient();
  const toast = useToast();
  const [dialog, setDialog] = useState<'manual' | 'recalculate' | null>(null);
  const [day, setDay] = useState<AttendanceDay | null>(null);
  const done = async (message: string) => {
    setDialog(null);
    toast(message);
    await client.invalidateQueries();
  };
  const range = [{ name: 'from', label: t('common.from'), type: 'date' as const, required: true }, { name: 'to', label: t('common.to'), type: 'date' as const, required: true }];
  return (
    <>
      <CrudPage<AttendanceDay> title={t('attendance.title')} path="/attendance" columns={useAttendanceColumns(true)} initialFilters={{ from: today(), to: today() }}
        filters={[...range,
          { name: 'branchId', label: t('org.branch'), type: 'select', source: branchSource },
          { name: 'employeeId', label: t('employees.employee'), type: 'select', source: employeeSource },
          { name: 'status', label: t('common.status'), type: 'select', options: enumOptions('attendanceStatus', ATTENDANCE_STATUSES) },
        ]}
        headerActions={canWrite && (
          <>
            <Button onClick={() => setDialog('recalculate')}><RefreshCw size={16} />{t('attendance.recalculate')}</Button>
            <Button variant="primary" onClick={() => setDialog('manual')}><Plus size={16} />{t('attendance.manual')}</Button>
          </>
        )}
        rowActions={(d) => <Button variant="ghost" aria-label={t('attendance.punches')} title={t('attendance.punches')} onClick={() => setDay(d)}><ListChecks size={16} /></Button>} />
      {day && <Punches day={day} onClose={() => setDay(null)} />}
      {dialog === 'manual' && (
        <Modal title={t('attendance.manual')} onClose={() => setDialog(null)}>
          <p className="muted">{t('attendance.manualHint')}</p>
          <EntityForm initial={{ date: today() }} onCancel={() => setDialog(null)}
            fields={[
              { name: 'employeeId', label: t('employees.employee'), type: 'select', required: true, source: employeeSource },
              { name: 'date', label: t('common.date'), type: 'date', required: true },
              { name: 'checkIn', label: t('attendance.checkIn'), type: 'time' },
              { name: 'checkOut', label: t('attendance.checkOut'), type: 'time' },
              { name: 'reason', label: t('common.reason'), type: 'textarea', required: true },
            ]}
            onSubmit={async (v) => { await api.post('/attendance/manual', v); await done(t('common.saved')); }} />
        </Modal>
      )}
      {dialog === 'recalculate' && (
        <Modal title={t('attendance.recalculate')} onClose={() => setDialog(null)}>
          <EntityForm initial={{ from: today(), to: today() }} submitLabel={t('attendance.recalculate')} onCancel={() => setDialog(null)}
            fields={[...range, { name: 'branchId', label: t('org.branch'), type: 'select', source: branchSource, wide: true }]}
            onSubmit={async (v) => { await api.post('/attendance/recalculate', v); await done(t('attendance.recalculated')); }} />
        </Modal>
      )}
    </>
  );
}
