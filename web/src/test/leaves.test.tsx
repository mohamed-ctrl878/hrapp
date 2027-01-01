import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it } from 'vitest';
import { App } from '../App';
import { list, mockApi, session } from './mock-api';

beforeEach(() => window.history.pushState({}, '', '/leaves'));
const leave = (status: string, employeeId = 'e1') => ({
  id: 'l1', status, reason: null, days: 3, startDate: '2026-01-04', endDate: '2026-01-06', leaveType: { id: 't1', name: 'Annual' }, employee: { id: employeeId, name: 'Ali', branch: { id: 'b', name: 'Cairo' } },
});
const withEmployee = (s: ReturnType<typeof session>) => ({ data: { ...s.data, user: { ...s.data.user, employeeId: 'e1' } } });

it('lets an employee request leave for themselves and withdraw it, but not approve it', async () => {
  const rows: object[] = [];
  const calls = mockApi({
    'POST /auth/refresh': () => withEmployee(session({ 'leaves.read': 'self', 'leaves.request': 'self' }, 'EMPLOYEE')),
    'GET /leaves': () => list(rows), 'GET /leave-types': () => list([{ id: 't1', name: 'Annual' }]),
    'POST /leaves': () => { rows.push(leave('PENDING')); return { data: {} }; }, 'POST /leaves/l1/cancel': () => ({ data: {} }),
  });
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'Request leave' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.queryByLabelText(/^Employee/)).toBeNull();
  await dialog.findByRole('option', { name: 'Annual' });
  await userEvent.selectOptions(dialog.getByLabelText(/^Leave type/), 't1');
  await userEvent.type(dialog.getByLabelText(/^From/), '2026-01-04');
  await userEvent.type(dialog.getByLabelText(/^To/), '2026-01-06');
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Cancel request' }));
  expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  await screen.findByText('Cancelled');
  expect(calls.find((c) => c.key === 'POST /leaves')!.body).toMatchObject({ leaveTypeId: 't1', startDate: '2026-01-04' });
});

it('lets a manager reject with a note, but hides decisions on their own request', async () => {
  let row = leave('PENDING', 'e2');
  const calls = mockApi({
    'POST /auth/refresh': () => withEmployee(session({ 'leaves.read': 'branch', 'leaves.request': 'self', 'leaves.approve': 'branch' }, 'BRANCH_MANAGER')),
    'GET /leaves': () => list([row]), 'POST /leaves/l1/reject': () => { row = leave('PENDING', 'e1'); return { data: {} }; },
  });
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'Reject' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.type(dialog.getByLabelText('Decision note'), 'Busy week');
  await userEvent.click(dialog.getByRole('button', { name: 'Reject' }));
  await screen.findByRole('button', { name: 'Cancel request' });
  expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  expect(calls.find((c) => c.key === 'POST /leaves/l1/reject')!.body).toEqual({ note: 'Busy week' });
});
