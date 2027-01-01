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
