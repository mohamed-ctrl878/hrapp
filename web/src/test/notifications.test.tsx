import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { App } from '../App';
import { isListening, receive } from './fake-socket';
import { list, mockApi, session } from './mock-api';

it('shows a live notification, counts it, and marks it read when opened', async () => {
  window.history.pushState({}, '', '/audit');
  const inbox: { id: string; type: string; data: object; readAt: string | null; createdAt: string }[] = [];
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'audit.read': 'all', 'devices.read': 'all' }),
    'GET /audit-logs': () => list([]), 'GET /devices': () => list([]),
    'GET /notifications': () => ({ data: inbox, meta: { ...list(inbox).meta, unread: inbox.filter((n) => !n.readAt).length } }),
    'POST /notifications/n1/read': () => { inbox[0]!.readAt = 'now'; return { data: {} }; },
  });
  render(<App />);
  await screen.findByRole('button', { name: 'Notifications, 0 unread' });
  await waitFor(() => expect(isListening('notification')).toBe(true));
  inbox.push({ id: 'n1', type: 'DEVICE_OFFLINE', data: { device: 'Gate' }, readAt: null, createdAt: '2026-01-05T07:00:00Z' });
  act(() => receive('notification', inbox[0]));
  expect(await screen.findByText('Fingerprint device “Gate” went offline')).toBeInTheDocument();
  await userEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
  await userEvent.click(screen.getByRole('button', { name: /went offline/ }));
  expect(await screen.findByRole('heading', { name: 'Fingerprint devices' })).toBeInTheDocument();
  await screen.findByRole('button', { name: 'Notifications, 0 unread' });
  expect(calls.some((c) => c.key === 'POST /notifications/n1/read')).toBe(true);
});
