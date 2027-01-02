import { useTranslation } from 'react-i18next';
import { formatDate, formatMinutes, formatTime } from '../lib/format';
import { localName, type Named } from '../lib/options';
import { EmployeeLink } from './EmployeeLink';
import { Badge, type Column, type Tone } from './ui';

export interface AttendanceDay {
  id: string; date: string; status: string; checkIn: string | null; checkOut: string | null; workedMinutes: number; lateMinutes: number; earlyLeaveMinutes: number; overtimeMinutes: number; missingCheckOut: boolean;
  employee: Named & { code: string; branch: Named & { timezone: string } }; shift: Named | null;
}
export const ATTENDANCE_TONE: Record<string, Tone> = { PRESENT: 'good', LATE: 'warn', EARLY_LEAVE: 'warn', ABSENT: 'bad', LEAVE: 'info', HOLIDAY: 'neutral', DAY_OFF: 'neutral' };
export const ATTENDANCE_STATUSES = Object.keys(ATTENDANCE_TONE);

/** Times show in the branch's zone, not the viewer's. */
export const useAttendanceColumns = (withEmployee: boolean): Column<AttendanceDay>[] => {
  const { t } = useTranslation();
  return [
    { key: 'date', label: t('common.date'), render: (d) => formatDate(d.date) },
    ...(withEmployee ? [
      { key: 'employee', label: t('employees.employee'), render: (d: AttendanceDay) => <EmployeeLink employee={d.employee} tab="attendance" /> },
      { key: 'branch', label: t('org.branch'), render: (d: AttendanceDay) => localName(d.employee.branch) },
    ] : []),
    { key: 'status', label: t('common.status'), render: (d) => <Badge tone={ATTENDANCE_TONE[d.status]}>{t(`enums.attendanceStatus.${d.status}`)}</Badge> },
    { key: 'checkIn', label: t('attendance.checkIn'), render: (d) => formatTime(d.checkIn, d.employee.branch.timezone) },
    { key: 'checkOut', label: t('attendance.checkOut'), render: (d) => (d.missingCheckOut ? <Badge tone="warn">{t('attendance.missing')}</Badge> : formatTime(d.checkOut, d.employee.branch.timezone)) },
    { key: 'workedMinutes', label: t('attendance.worked'), numeric: true, render: (d) => formatMinutes(d.workedMinutes) },
    { key: 'lateMinutes', label: t('attendance.late'), numeric: true, render: (d) => formatMinutes(d.lateMinutes) },
    { key: 'earlyLeaveMinutes', label: t('attendance.early'), numeric: true, render: (d) => formatMinutes(d.earlyLeaveMinutes) },
    { key: 'overtimeMinutes', label: t('attendance.overtime'), numeric: true, render: (d) => formatMinutes(d.overtimeMinutes) },
  ];
};
