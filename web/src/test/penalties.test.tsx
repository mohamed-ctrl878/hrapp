import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { App } from '../App';
import { list, mockApi, session } from './mock-api';

const penalty = { id: 'p1', status: 'PENDING', date: '2026-01-05', reason: 'Late', method: 'DAYS', value: '0.5', attachmentName: null, employee: { id: 'e1', name: 'Ali', branch: { id: 'b', name: 'Cairo' } }, penaltyType: { id: 't', name: 'Half day' } };

it('lets HR approve a penalty and create a warning type without a value', async () => {
  window.history.pushState({}, '', '/penalties');
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'penalties.read': 'all', 'penalties.create': 'all', 'penalties.approve': 'all', 'penalties.configure': 'all', 'payroll.manage': 'all' }),
    'GET /penalties': () => list([penalty]), 'POST /penalties/p1/approve': () => ({ data: {} }), 'GET /penalty-types': () => list([]), 'POST /penalty-types': () => ({ data: {} }),
  });
  render(<App />);
  expect(await screen.findByText('0.50 days')).toBeInTheDocument();
  // Without access to profiles, a name is only a name.
  expect(screen.queryByRole('link', { name: 'Ali' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
  await screen.findByText('Approved', { selector: '.toast' });
  await userEvent.click(screen.getByRole('tab', { name: 'Penalty types' }));
  await userEvent.click(screen.getByRole('button', { name: 'Add' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.type(dialog.getByLabelText(/^Name \*/), 'Warning');
  await userEvent.selectOptions(dialog.getByLabelText(/^Deduction method/), 'WARNING');
  expect(dialog.queryByLabelText(/^Value/)).toBeNull();
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
  await screen.findByText('Saved');
  expect(calls.find((c) => c.key === 'POST /penalty-types')!.body).toMatchObject({ method: 'WARNING', value: 0 });
});

it('shows employees their penalties with no actions', async () => {
  window.history.pushState({}, '', '/penalties');
  mockApi({ 'POST /auth/refresh': () => session({ 'penalties.read': 'self' }, 'EMPLOYEE'), 'GET /penalties': () => list([{ ...penalty, status: 'APPROVED' }]) });
  render(<App />);
  await screen.findByText('Half day');
  expect(screen.queryByRole('tab')).toBeNull();
  for (const name of ['Record penalty', 'Approve', 'Cancel request']) expect(screen.queryByRole('button', { name })).toBeNull();
});

it('lets HR build a rule step by step, and see what it would do', async () => {
  window.history.pushState({}, '', '/penalties');
  const type = { id: 't1', name: 'Warning', method: 'WARNING', value: '0' }, half = { id: 't2', name: 'Half', method: 'DAYS', value: '0.5' };
  const rule = { id: 'r1', name: 'Late 15', trigger: 'LATE', minMinutes: 15, branch: null, department: null, autoApprove: true, replacesTime: true, isActive: true, steps: [{ penaltyTypeId: 't1', penaltyType: type }, { penaltyTypeId: 't2', penaltyType: half }] };
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'employees.read': 'all', 'penalties.read': 'all', 'penalties.configure': 'all', 'payroll.manage': 'all' }),
    'GET /penalties': () => list([{ ...penalty, reason: 'Late 15', trigger: 'LATE', minutes: 20, occurrence: 2 }]), 'GET /penalty-types': () => list([type, half]), 'GET /branch-options': () => list([]),
    'GET /penalty-rules': () => list([rule]), 'POST /penalty-rules': () => ({ data: {} }), 'POST /penalty-rules/apply': () => ({ data: { created: 3, updated: 0, withdrawn: 1 } }),
    'GET /penalty-rules/r1/preview': () => ({ data: [{ employee: { id: 'e1', name: 'Ali', code: 'E1' }, date: '2026-01-05', minutes: 20, occurrence: 2, penaltyType: half, method: 'DAYS', value: 0.5 }] }),
  });
  render(<App />);
  expect(await screen.findByText('Late 15: Lateness (20 minutes), time no. 2')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Ali' })).toHaveAttribute('href', '/employees/e1?tab=penalties');
  await userEvent.click(screen.getByRole('tab', { name: 'Penalty rules' }));
  expect(await screen.findByText('Half (0.50 days)')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Try the rule' }));
  expect(await screen.findByText(/Violations: 1, employees: 1, days deducted: 0.50/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  await userEvent.click(screen.getByRole('button', { name: 'Apply now' }));
  await screen.findByText('New penalties: 3, changed: 0, withdrawn: 1');

  await userEvent.click(screen.getByRole('button', { name: 'New rule' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.type(dialog.getByLabelText(/^Name \*/), 'My rule');
  expect(dialog.queryByLabelText('Second time')).toBeNull();
  await dialog.findAllByRole('option', { name: 'Half (0.50 days)' });
  await userEvent.selectOptions(dialog.getByLabelText(/^First time/), 't1');
  await userEvent.selectOptions(dialog.getByLabelText('Second time'), 't2');
  await userEvent.selectOptions(dialog.getByLabelText(/^Effect on pay/), 'penalty');
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
  await screen.findByText('Saved');
  const body = calls.find((c) => c.key === 'POST /penalty-rules')!.body as Record<string, unknown>;
  expect(body).toMatchObject({ trigger: 'LATE', minMinutes: 15, steps: ['t1', 't2'], replacesTime: true, autoApprove: false });
  expect(body).not.toHaveProperty('time');
});

it('lets HR add an attendance reward', async () => {
  window.history.pushState({}, '', '/penalties?tab=rewards');
  const row = { id: 'w1', name: 'Perfect month', method: 'FIXED', value: '500', maxLateDays: 0, maxAbsentDays: 1, maxLeaveDays: null, startMonth: '2026-02-01T00:00:00.000Z', isActive: true, branch: null, department: null };
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'penalties.read': 'all', 'payroll.manage': 'all' }), 'GET /attendance-rewards': () => list([row]), 'POST /attendance-rewards': () => ({ data: {} }), 'GET /branch-options': () => list([]),
  });
  render(<App />);
  expect(await screen.findByText('late: 0, absent: 1, leave: does not matter')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'New reward' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.type(dialog.getByLabelText(/^Name \*/), 'Bonus');
  await userEvent.type(dialog.getByLabelText(/^Reward value/), '300');
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
  await screen.findByText('Saved');
  expect(calls.find((c) => c.key === 'POST /attendance-rewards')!.body).toMatchObject({ name: 'Bonus', method: 'FIXED', value: 300, maxLateDays: 0, maxAbsentDays: 0, maxLeaveDays: null });
});
