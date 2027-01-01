import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it } from 'vitest';
import { App } from '../App';
import { list, mockApi, session } from './mock-api';

beforeEach(() => window.history.pushState({}, '', '/organization'));
const branch = { id: 'b1', code: 'CAI', name: 'القاهرة', nameEn: 'Cairo', location: null, timezone: 'Africa/Cairo', workStart: '09:00', workEnd: '17:00', offDays: [5], isActive: true };

it('edits a branch and sends days off as numbers', async () => {
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'org.read': 'all', 'org.write': 'all' }),
    'GET /branches': () => list([branch]),
    'PUT /branches/b1': () => ({ data: branch }),
  });
  render(<App />);
  expect(await screen.findByText('Cairo')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.click(dialog.getByLabelText('Saturday'));
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('Saved')).toBeInTheDocument();
  expect(calls.find((c) => c.key === 'PUT /branches/b1')!.body).toMatchObject({ offDays: [5, 6], code: 'CAI' });
});

it('is read-only without the write permission, and hides salary bands', async () => {
  mockApi({
    'POST /auth/refresh': () => session({ 'org.read': 'branch' }, 'BRANCH_MANAGER'),
    'GET /branches': () => list([branch]),
    'GET /grades': () => list([{ id: 'g1', name: 'G1', level: 1 }]),
  });
  render(<App />);
  await screen.findByText('Cairo');
  expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  await userEvent.click(screen.getByRole('tab', { name: 'Grades' }));
  await screen.findByText('G1');
  expect(screen.queryByText('Minimum salary')).toBeNull();
});
