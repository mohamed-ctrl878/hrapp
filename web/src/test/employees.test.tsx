import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { App } from '../App';
import { list, mockApi, session } from './mock-api';

const employee = {
  id: 'e1', code: 'EMP-0001', name: 'أحمد', nameEn: 'Ahmed', nationalId: '123', hireDate: '2026-01-01T00:00:00.000Z', terminationDate: null, status: 'ACTIVE', phone: null, email: null, address: null, deviceUserId: '7',
  branchId: 'b1', branch: { id: 'b1', name: 'القاهرة', nameEn: 'Cairo' }, department: null, position: null, grade: null, manager: null,
};

it('registers an employee, offering only departments of the chosen branch', async () => {
  window.history.pushState({}, '', '/employees');
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'employees.read': 'all', 'employees.write': 'all' }),
    'GET /employees': () => list([employee]),
    'GET /branch-options': () => ({ data: [employee.branch] }),
    'GET /departments': (_b, url) => list(url.searchParams.get('branchId') === 'b1' ? [{ id: 'd1', name: 'Sales' }] : []),
    'GET /positions': () => list([]), 'GET /grades': () => list([]),
    'POST /employees': () => ({ data: employee }),
  });
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'New employee' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.type(dialog.getByLabelText(/^Name \*/), 'Mona');
  await userEvent.type(dialog.getByLabelText(/^National ID/), '29901011234567');
  await userEvent.type(dialog.getByLabelText(/^Hire date/), '2026-05-01');
  expect(dialog.queryByRole('option', { name: 'Sales' })).toBeNull();
  await dialog.findByRole('option', { name: 'Cairo' });
  await userEvent.selectOptions(dialog.getByLabelText(/^Branch/), 'b1');
  await dialog.findByRole('option', { name: 'Sales' });
  await userEvent.selectOptions(dialog.getByLabelText('Department'), 'd1');
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
  await screen.findByText('Saved');
  expect(calls.find((c) => c.key === 'POST /employees')!.body).toMatchObject({ name: 'Mona', hireDate: '2026-05-01', branchId: 'b1', departmentId: 'd1', code: null, status: 'ACTIVE' });
});

it('gives an employee their own profile, without management actions', async () => {
  window.history.pushState({}, '', '/');
  const s = session({ 'employees.read': 'self' }, 'EMPLOYEE');
  mockApi({
    'POST /auth/refresh': () => ({ data: { ...s.data, user: { ...s.data.user, employeeId: 'e1' } } }),
    'GET /employees/e1': () => ({ data: employee }),
    'GET /employees/e1/documents': () => ({ data: [{ id: 'd', type: 'CONTRACT', fileName: 'c.pdf', createdAt: '2026-01-01' }] }),
  });
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Ahmed' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Employees' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'End service' })).toBeNull();
  await userEvent.click(screen.getByRole('tab', { name: 'Documents' }));
  expect(await screen.findByText('c.pdf')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Upload document' })).toBeNull();
});
