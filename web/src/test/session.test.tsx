import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { App } from '../App';
import { setAccessToken } from '../lib/api';
import { errorResponse, mockApi, session } from './mock-api';

beforeEach(() => setAccessToken(null));
const user = () => session({ 'employees.read': 'all' });

it('waits for a restarting API instead of asking for the password', async () => {
  window.history.pushState({}, '', '/account');
  let tries = 0;
  mockApi({ 'POST /auth/refresh': () => (++tries < 2 ? errorResponse(502, 'UNKNOWN') : user()) });
  render(<App />);
  expect(await screen.findByText('Mona')).toBeInTheDocument();
  expect(tries).toBe(2);
});

it('asks for the password at once when the session was refused', async () => {
  let tries = 0;
  mockApi({ 'POST /auth/refresh': () => { tries += 1; return errorResponse(401, 'UNAUTHORIZED'); } });
  const { container } = render(<App />);
  await expect.poll(() => container.querySelector('input[type=password]')).not.toBeNull();
  expect(tries).toBe(1);
});

it('stays signed in when a token expires while the API is down', async () => {
  window.history.pushState({}, '', '/employees');
  let down = false;
  mockApi({
    'POST /auth/refresh': () => (down ? errorResponse(503, 'UNKNOWN') : user()),
    'GET /employees': () => { down = true; return errorResponse(401, 'UNAUTHORIZED'); },
  });
  render(<App />);
  await screen.findByText('Mona');
  await expect.poll(() => down).toBe(true);
  await new Promise((r) => setTimeout(r, 300));
  expect(screen.getByText('Mona')).toBeInTheDocument();
});
