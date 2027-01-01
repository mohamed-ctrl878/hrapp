import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it } from 'vitest';
import { App } from '../App';
import i18n from '../i18n';
import { formatDateTime, formatMinutes } from '../lib/format';
import { list, mockApi, session } from './mock-api';

beforeEach(() => window.history.pushState({}, '', '/attendance'));
const day = {
  id: 'd', date: '2026-01-05T00:00:00.000Z', status: 'LATE', checkIn: '2026-01-05T07:40:00.000Z', checkOut: null, workedMinutes: 0, lateMinutes: 40, earlyLeaveMinutes: 0, overtimeMinutes: 0, missingCheckOut: true,
  employee: { id: 'e1', code: 'E1', name: 'Ali', branch: { id: 'b', name: 'Cairo', timezone: 'Africa/Cairo' } }, shift: null,
};

it('shows times in the branch time zone and flags a missing check-out', async () => {
  mockApi({ 'POST /auth/refresh': () => session({ 'attendance.read': 'all' }), 'GET /attendance': () => list([day]) });
  render(<App />);
  const row = within((await screen.findByText('Ali')).closest('tr')!);
  expect(row.getByText('09:40')).toBeInTheDocument();
  expect(row.getByText('0:40')).toBeInTheDocument();
  expect(row.getByText('No check-out recorded')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Manual entry' })).toBeNull();
});

it('sends a manual entry with its reason', async () => {
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'attendance.read': 'all', 'attendance.write': 'all' }),
    'GET /attendance': () => list([]), 'GET /employees': () => list([{ id: 'e1', code: 'E1', name: 'Ali' }]), 'POST /attendance/manual': () => ({ data: [] }),
  });
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'Manual entry' }));
  const dialog = within(screen.getByRole('dialog'));
  await dialog.findByRole('option', { name: 'Ali · E1' });
  await userEvent.selectOptions(dialog.getByLabelText(/^Employee/), 'e1');
  await userEvent.type(dialog.getByLabelText('Check-in'), '09:05');
  await userEvent.type(dialog.getByLabelText(/^Reason/), 'Device was down');
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
  await screen.findByText('Saved');
  expect(calls.find((c) => c.key === 'POST /attendance/manual')!.body).toMatchObject({ employeeId: 'e1', checkIn: '09:05', checkOut: null, reason: 'Device was down' });
});

it('leaves a mistaken device punch out with a reason, and can count it again', async () => {
  let punch = { id: 'p1', timestamp: '2026-01-05T15:30:00.000Z', source: 'DEVICE', reason: null, excludedAt: null as string | null, excludeReason: null as string | null };
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'attendance.read': 'all', 'attendance.write': 'all' }),
    'GET /attendance': () => list([day]), 'GET /attendance/punches': () => ({ data: [punch] }),
    'POST /attendance/punches/p1/exclude': () => { punch = { ...punch, excludedAt: '2026-01-06T08:00:00.000Z', excludeReason: 'Walked past' }; return { data: punch }; },
    'POST /attendance/punches/p1/restore': () => { punch = { ...punch, excludedAt: null, excludeReason: null }; return { data: punch }; },
  });
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'Punches' }));
  expect(await screen.findByText('Counted')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Exclude punch' }));
  await userEvent.type(screen.getByLabelText(/^Reason/), 'Walked past');
  await userEvent.click(screen.getByRole('button', { name: 'Exclude punch' }));
  expect(await screen.findByText('Excluded')).toBeInTheDocument();
  expect(screen.getByText('Walked past')).toBeInTheDocument();
  expect(calls.find((c) => c.key === 'POST /attendance/punches/p1/exclude')!.body).toEqual({ reason: 'Walked past' });
  await userEvent.click(screen.getByRole('button', { name: 'Count this punch again' }));
  expect(await screen.findByText('Counted')).toBeInTheDocument();
});

it('formats punch times in the branch time zone', async () => {
  await i18n.changeLanguage('en');
  expect(formatDateTime('2026-01-05T07:40:00Z', 'Africa/Cairo')).toContain('09:40');
  expect(formatDateTime('2026-01-05T07:40:00Z', 'Asia/Dubai')).toContain('11:40');
});

it('formats durations in both languages', async () => {
  await i18n.changeLanguage('en');
  expect([formatMinutes(0), formatMinutes(65)]).toEqual(['—', '1:05']);
  await i18n.changeLanguage('ar');
  expect(formatMinutes(65)).toBe('1:05');
});
