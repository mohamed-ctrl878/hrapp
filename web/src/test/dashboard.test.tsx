import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { App } from '../App';
import { list, mockApi, session } from './mock-api';

const counts = { employees: 10, present: 7, late: 2, absent: 1, onLeave: 1, attendanceRate: 87.5 };
const group = (i: number) => ({ ...counts, id: `d${i}`, name: `Dept ${i}`, nameEn: null, employees: 20 - i });
const data = {
  date: '2026-01-14', updatedAt: '2026-01-14T09:00:00Z', totals: counts, branches: [{ ...counts, id: 'b1', name: 'Cairo', nameEn: null }], departments: Array.from({ length: 10 }, (_, i) => group(i)),
  trend: Array.from({ length: 14 }, (_, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, present: 7, absent: 1, attendanceRate: i === 1 ? null : 87.5 })),
  alerts: { wrongClocks: [{ id: 'y', name: 'Lobby', clockOffsetMinutes: 60, branch: { id: 'b1', name: 'Cairo' } }], offlineDevices: [{ id: 'x', name: 'Gate', lastSeenAt: null, branch: { id: 'b1', name: 'Cairo' } }], pendingLeaves: 3, pendingPermissions: 0, pendingPenalties: 0 },
};

it('opens first for HR, with totals, alerts, and charts that also read as tables', async () => {
  window.history.pushState({}, '', '/');
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'dashboard.read': 'all', 'employees.read': 'all', 'org.read': 'all' }), 'GET /dashboard/kpis': () => ({ data }), 'GET /branch-options': () => list([{ id: 'b1', name: 'Cairo' }]),
  });
  render(<App />);
  expect(await screen.findByText(/Wrong device clock: Lobby, Cairo branch/)).toHaveTextContent('Clock 1:00 ahead');
  expect((await screen.findByText('Present today')).nextSibling).toHaveTextContent('7');
  const alerts = within(screen.getByRole('region', { name: 'Needs attention' }));
  expect(alerts.getByRole('link', { name: /Leave requests waiting/ })).toHaveAttribute('href', '/leaves');
  expect(alerts.queryByText(/Penalties awaiting/)).toBeNull();
  expect(alerts.getByText(/Device offline: Gate/)).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Employees by branch' })).toBeNull(); // one branch is no comparison

  const departments = within(screen.getByRole('region', { name: 'Employees by department' }));
  expect(departments.getAllByText('Other')).toHaveLength(1); // the last 3 of 10 are grouped
  expect(departments.getByText('Dept 9')).toBeInTheDocument(); // but listed in the table
  expect(within(screen.getByRole('region', { name: /last 14 days/ })).getAllByLabelText(/No work scheduled/)).toHaveLength(1);

  await userEvent.selectOptions(await screen.findByLabelText('Branch'), await screen.findByRole('option', { name: 'Cairo' }));
  await expect.poll(() => calls.some((c) => c.url.search.includes('branchId=b1'))).toBe(true);
});
