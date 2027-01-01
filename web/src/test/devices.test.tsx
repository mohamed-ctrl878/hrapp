import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { App } from '../App';
import { list, mockApi, session } from './mock-api';

const device = { id: 'd1', name: 'Gate', ip: '10.0.0.1', port: 4370, branch: { id: 'b', name: 'Cairo' }, isActive: true, isOnline: false, lastSeenAt: null, lastError: 'ETIMEDOUT' };

it('lets a system admin request a sync and create a key that shows once', async () => {
  window.history.pushState({}, '', '/devices');
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'devices.read': 'all', 'devices.manage': 'all' }, 'SYSTEM_ADMIN'),
    'GET /devices': () => list([device]), 'POST /devices/d1/sync': () => ({ data: {} }),
    'GET /api-keys': () => ({ data: [] }), 'POST /api-keys': () => ({ data: { key: 'hrk_secret' } }),
  });
  render(<App />);
  expect(await screen.findByText('Offline')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Sync now' }));
  await screen.findByText('The sync will start in a moment');
  expect(calls.some((c) => c.key === 'POST /devices/d1/sync')).toBe(true);
  await userEvent.click(screen.getByRole('tab', { name: 'API keys' }));
  await userEvent.click(screen.getByRole('button', { name: 'New key' }));
  await userEvent.type(screen.getByLabelText(/^Key name/), 'Sync');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('hrk_secret')).toBeInTheDocument();
});

it('shows how far a device clock is off', async () => {
  window.history.pushState({}, '', '/devices');
  mockApi({
    'POST /auth/refresh': () => session({ 'devices.read': 'all' }),
    'GET /devices': () => list([{ ...device, clockOffsetMinutes: 60 }, { ...device, id: 'd2', name: 'Lobby', clockOffsetMinutes: -95 }, { ...device, id: 'd3', name: 'Store', clockOffsetMinutes: null }]),
  });
  render(<App />);
  expect(await screen.findByText('Clock 1:00 ahead')).toBeInTheDocument();
  expect(screen.getByText('Clock 1:35 behind')).toBeInTheDocument();
});

it('lets HR look without managing', async () => {
  window.history.pushState({}, '', '/devices');
  mockApi({ 'POST /auth/refresh': () => session({ 'devices.read': 'all' }), 'GET /devices': () => list([device]) });
  render(<App />);
  await screen.findByText('Gate');
  expect(screen.queryByRole('button', { name: 'Sync now' })).toBeNull();
  expect(screen.queryByRole('tab', { name: 'API keys' })).toBeNull();
});
