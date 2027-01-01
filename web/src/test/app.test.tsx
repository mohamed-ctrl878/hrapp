import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App';
import i18n from '../i18n';
import { errorResponse, list, mockApi, session } from './mock-api';

beforeEach(async () => {
  window.history.pushState({}, '', '/');
  await i18n.changeLanguage('ar');
});

describe('language', () => {
  it('starts in Arabic RTL and switches to English LTR', async () => {
    mockApi({});
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'English' }));
    expect(document.documentElement).toHaveAttribute('dir', 'ltr');
    expect(localStorage.getItem('hrms.language')).toBe('en');
    await userEvent.click(screen.getByRole('button', { name: 'العربية' }));
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
  });
});

describe('sign in', () => {
  it('shows a translated error, then opens the app in the language of the account', async () => {
    let ok = false;
    mockApi({
      'POST /auth/login': () => (ok ? session({ 'users.manage': 'all' }, 'SYSTEM_ADMIN') : errorResponse(401, 'BAD_CREDENTIALS')),
      'GET /users': () => list([]),
    });
    render(<App />);
    await userEvent.type(await screen.findByLabelText('البريد الإلكتروني'), 'a@b.c');
    await userEvent.type(screen.getByLabelText('كلمة المرور'), 'secret');
    await userEvent.click(screen.getByRole('button', { name: 'دخول' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('البريد الإلكتروني أو كلمة المرور غير صحيحة');
    ok = true;
    await userEvent.click(screen.getByRole('button', { name: 'دخول' }));
    expect(await screen.findByRole('heading', { name: 'Users & roles' })).toBeInTheDocument();
  });

  it('shows only the pages the role may open', async () => {
    mockApi({ 'POST /auth/refresh': () => session({ 'audit.read': 'all' }), 'GET /audit-logs': () => list([]) });
    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Menu' });
    expect(within(nav).getByRole('link', { name: 'Audit log' })).toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Users & roles' })).toBeNull();
  });
});

describe('expired access token', () => {
  it('refreshes once and repeats the request', async () => {
    let first = true;
    const calls = mockApi({
      'POST /auth/refresh': () => session({ 'users.manage': 'all' }, 'SYSTEM_ADMIN'),
      'GET /users': () => {
        if (!first) return list([{ id: '1', name: 'Sara', email: 's@x.y', role: 'EMPLOYEE', isActive: true, lastLoginAt: null }]);
        first = false;
        return errorResponse(401, 'TOKEN_INVALID');
      },
    });
    render(<App />);
    expect(await screen.findByText('Sara')).toBeInTheDocument();
    expect(calls.filter((c) => c.key === 'POST /auth/refresh')).toHaveLength(2); // on load, and after the 401
  });

  it('returns to sign-in when the refresh fails', async () => {
    let n = 0;
    mockApi({
      'POST /auth/refresh': () => (n++ ? errorResponse(401, 'UNAUTHORIZED') : session({ 'users.manage': 'all' })),
      'GET /users': () => errorResponse(401, 'TOKEN_INVALID'),
    });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });
});

describe('creating a record', () => {
  it('posts the form and reloads the list', async () => {
    const users: object[] = [];
    const calls = mockApi({
      'POST /auth/refresh': () => session({ 'users.manage': 'all' }, 'SYSTEM_ADMIN'),
      'GET /users': () => list(users),
      'POST /users': (b) => { users.push({ id: '1', ...(b as object) }); return { data: {} }; },
    });
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'New user' }));
    const dialog = within(screen.getByRole('dialog'));
    await userEvent.type(dialog.getByLabelText(/^Name/), 'Omar');
    await userEvent.type(dialog.getByLabelText(/^Email/), 'omar@x.y');
    await userEvent.selectOptions(dialog.getByLabelText(/^Role/), 'HR_MANAGER');
    await userEvent.type(dialog.getByLabelText(/^Password/), 'long-password-1');
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('omar@x.y')).toBeInTheDocument();
    expect(calls.find((c) => c.key === 'POST /users')!.body).toMatchObject({ name: 'Omar', role: 'HR_MANAGER', language: 'ar', isActive: true });
  });
});
