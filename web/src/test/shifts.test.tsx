import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { App } from '../App';
import { list, mockApi, session } from './mock-api';

it('assigns a rotating pattern with rest days', async () => {
  window.history.pushState({}, '', '/shifts?tab=assignments');
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'shifts.read': 'all', 'shifts.write': 'all' }),
    'GET /schedules': () => list([]),
    'GET /employees': () => list([{ id: 'e1', code: 'E1', name: 'Ali' }]),
    'GET /shifts': () => list([{ id: 's1', name: 'Morning', startTime: '08:00', endTime: '16:00' }]),
    'POST /schedules/assign': () => ({ data: {} }),
  });
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'Assign a shift' }));
  const dialog = within(screen.getByRole('dialog'));
  await dialog.findByRole('option', { name: 'Ali · E1' });
  await userEvent.selectOptions(dialog.getByLabelText(/^Employee/), 'e1');
  await userEvent.click(dialog.getByRole('button', { name: 'Add step' }));
  await userEvent.selectOptions(dialog.getByLabelText('Shift 1'), 's1');
  await userEvent.click(dialog.getByRole('button', { name: 'Assign a shift' }));
  await screen.findByText('Saved');
  const body = calls.find((c) => c.key === 'POST /schedules/assign')!.body as Record<string, unknown>;
  expect(body).toMatchObject({ employeeId: 'e1', offDays: [5, 6], steps: [{ shiftId: 's1', days: 7 }, { shiftId: null, days: 7 }] });
  expect(body).not.toHaveProperty('target');
  expect(body).not.toHaveProperty('departmentId');
});
