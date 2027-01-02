import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { App } from '../App';
import { list, mockApi, session } from './mock-api';

const employee = {
  id: 'e1', code: 'EMP-0001', name: 'أحمد', nameEn: 'Ahmed', nationalId: '123', hireDate: '2026-01-01T00:00:00.000Z', terminationDate: null, status: 'ACTIVE', phone: null, email: null, address: null, deviceUserId: '7',
  branchId: 'b1', branch: { id: 'b1', name: 'القاهرة', nameEn: 'Cairo' }, department: null, position: null, grade: null, manager: null,
  papers: { uploaded: ['t1'], exempt: [], missing: ['t2'] }, photo: null,
};
const types = [{ id: 't1', name: 'ID', isRequired: true, isActive: true }, { id: 't2', name: 'Contract', isRequired: true, isActive: true }, { id: 't3', name: 'Insurance', isRequired: false, isActive: true }];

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
    'GET /document-types': () => list(types),
    'GET /employees/e1/documents': () => ({ data: [{ id: 'd', type: { id: 't1', name: 'ID' }, fileName: 'c.pdf', createdAt: '2026-01-01' }] }),
  });
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Ahmed' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Employees' })).toBeNull();
  expect(screen.queryByRole('combobox', { name: /^Find an employee/ })).toBeNull();
  expect(screen.queryByRole('button', { name: 'End service' })).toBeNull();
  await userEvent.click(screen.getByRole('tab', { name: 'Papers' }));
  expect(await screen.findByText('c.pdf')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Upload document' })).toBeNull();
  expect(await screen.findByRole('cell', { name: 'Contract' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Upload' })).toBeNull();
});

it('shows who is missing which paper, and uploads it from the table', async () => {
  window.history.pushState({}, '', '/employees?tab=papers');
  const done = { ...employee, id: 'e2', code: 'EMP-0002', name: 'منى', nameEn: 'Mona', papers: { uploaded: ['t1'], exempt: ['t2'], missing: [] } };
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'employees.read': 'all', 'employees.write': 'all' }),
    'GET /employees': (_b, url) => list(url.searchParams.get('papers') === 'missing' ? [employee] : [employee, done]),
    'GET /document-types': () => list(types), 'GET /branch-options': () => ({ data: [] }),
    'POST /employees/e1/documents': () => ({ data: {} }),
  });
  render(<App />);
  const row = within((await screen.findByRole('link', { name: 'Ahmed' })).closest('tr')!);
  await screen.findByRole('columnheader', { name: 'Contract' });
  expect(screen.queryByRole('columnheader', { name: 'Insurance' })).toBeNull();
  expect(row.getByText('1 missing')).toBeInTheDocument();
  expect(within(screen.getByRole('link', { name: 'Mona' }).closest('tr')!).getByText('Not needed')).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Papers'), 'missing');
  await waitFor(() => expect(screen.queryByRole('link', { name: 'Mona' })).toBeNull());

  await userEvent.click(screen.getByRole('button', { name: 'Upload' }));
  const dialog = within(screen.getByRole('dialog'));
  await dialog.findByRole('option', { name: 'Contract' });
  expect(dialog.getByLabelText(/^Document type/)).toHaveValue('t2');
  await userEvent.upload(dialog.getByLabelText(/^Document \*/), new File(['%PDF'], 'c.pdf', { type: 'application/pdf' }));
  // jsdom takes a required file input for empty even after an upload, so the click alone would not submit.
  fireEvent.submit(dialog.getByRole('button', { name: 'Upload' }).closest('form')!);
  await screen.findByText('Saved');
  const body = calls.find((c) => c.key === 'POST /employees/e1/documents')!.body as FormData;
  expect(body.get('typeId')).toBe('t2');
  expect((body.get('file') as File).name).toBe('c.pdf');
});

it('gathers an employee’s records in one profile', async () => {
  window.history.pushState({}, '', '/employees/e1');
  const day = { id: 'a', date: new Date().toLocaleDateString('en-CA'), status: 'LATE', checkIn: '2026-01-05T07:20:00Z', checkOut: null, employee: { ...employee, branch: { ...employee.branch, timezone: 'Africa/Cairo' } }, shift: null };
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'employees.read': 'all', 'employees.write': 'all', 'penalties.read': 'all', 'penalties.create': 'all', 'leaves.read': 'all', 'leaves.request': 'all', 'payroll.manage': 'all', 'payslips.read': 'all', 'audit.read': 'all' }),
    'GET /employees/e1': () => ({ data: { ...employee, manager: { id: 'e9', name: 'Boss' } } }),
    'GET /employees/e1/attendance': () => ({ data: { totals: { days: { ABSENT: 2 }, workedMinutes: 600, lateMinutes: 20, overtimeMinutes: 0 }, days: [day] } }),
    'GET /schedules/plan/e1': () => ({ data: [{ date: '2026-01-09', type: 'OFF' }, { date: '2026-01-10', type: 'WORK', shift: { id: null, name: null, startTime: '08:00', endTime: '16:00' } }] }),
    'GET /leave-balances/e1': () => ({ data: [{ leaveType: { id: 'l', name: 'Annual' }, year: 2026, entitled: 21, used: 4, remaining: 17 }] }),
    'GET /penalties': () => list([]), 'POST /penalties': () => ({ data: {} }), 'GET /penalty-types': () => list([{ id: 'pt', name: 'Warning' }]),
    'GET /leaves': () => list([]), 'GET /permissions': () => list([]), 'GET /audit-logs': () => list([]),
  });
  render(<App />);
  expect(await screen.findByText('08:00–16:00')).toBeInTheDocument();
  expect(screen.getByText('Friday')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Boss' })).toHaveAttribute('href', '/employees/e9');
  expect(await screen.findByText('17')).toBeInTheDocument();
  expect(screen.getByText('10:00')).toBeInTheDocument();
  expect(screen.getByText('Late', { selector: '.badge' })).toBeInTheDocument();

  // A new penalty is for this employee, without asking who.
  await userEvent.click(screen.getByRole('tab', { name: 'Penalties' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Record penalty' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.queryByLabelText(/^Employee/)).toBeNull();
  await dialog.findByRole('option', { name: 'Warning' });
  await userEvent.selectOptions(dialog.getByLabelText(/^Penalty type/), 'pt');
  await userEvent.type(dialog.getByLabelText(/^Reason/), 'Test');
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
  await screen.findByText('Saved');
  expect(calls.find((c) => c.key === 'POST /penalties')!.body).toMatchObject({ employeeId: 'e1', penaltyTypeId: 'pt' });

  await userEvent.click(screen.getByRole('tab', { name: 'Leave & permissions' }));
  await screen.findByRole('heading', { name: 'Permissions' });
  await userEvent.click(screen.getByRole('tab', { name: 'Changes' }));
  await waitFor(() => expect(calls.some((c) => c.key === 'GET /audit-logs')).toBe(true));
  for (const key of ['GET /penalties', 'GET /leaves', 'GET /permissions']) expect(calls.filter((c) => c.key === key).every((c) => c.url.searchParams.get('employeeId') === 'e1')).toBe(true);
  expect(calls.find((c) => c.key === 'GET /audit-logs')!.url.searchParams.get('entityId')).toBe('e1');
});

it('exempts one employee from a paper', async () => {
  window.history.pushState({}, '', '/employees/e1?tab=documents');
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'employees.read': 'all', 'employees.write': 'all' }),
    'GET /employees/e1': () => ({ data: employee }), 'GET /document-types': () => list(types), 'GET /employees/e1/documents': () => ({ data: [] }),
    'PUT /employees/e1/document-exemptions/t2': () => ({ data: null }),
  });
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'Not needed from this employee' }));
  await waitFor(() => expect(calls.find((c) => c.key.startsWith('PUT'))?.body).toEqual({ exempt: true }));
});

it('lets HR choose the profile picture, or go back to the one on the device', async () => {
  window.history.pushState({}, '', '/employees/e1');
  let photo: object | null = null;
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'employees.read': 'all', 'employees.write': 'all' }),
    'GET /employees/e1': () => ({ data: { ...employee, photo } }),
    'POST /employees/e1/photo': () => { photo = { version: 'a', fromDevice: false }; return { data: {} }; },
    'POST /employees/e1/photo/from-device': () => { photo = { version: 'b', fromDevice: true }; return { data: {} }; },
    'GET /employees/e1/photo': () => ({ data: {} }),
  });
  render(<App />);
  const open = async () => { await userEvent.click(await screen.findByRole('button', { name: 'Change the profile picture' })); return within(screen.getByRole('dialog')); };
  await userEvent.upload((await open()).getByLabelText('Upload a picture'), new File(['x'], 'me.jpg', { type: 'image/jpeg' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(calls.some((c) => c.key === 'GET /employees/e1/photo')).toBe(true));
  const dialog = await open();
  expect(dialog.getByText(/will not replace it/)).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Use the fingerprint device’s photo' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  const after = await open();
  await after.findByText(/comes from the fingerprint device/);
  expect(after.queryByRole('button', { name: /^Use the/ })).toBeNull();
});

it('finds an employee from the header, by keyboard or mouse', async () => {
  window.history.pushState({}, '', '/account');
  const mona = { ...employee, id: 'e2', code: 'EMP-0002', nameEn: 'Mona' };
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'employees.read': 'all' }),
    'GET /employees': (_b, url) => (url.searchParams.get('search') === 'zzz' ? list([]) : { ...list([employee, mona]), meta: { total: 9, page: 1, pageSize: 8, pages: 2 } }),
    'GET /employees/e1': () => ({ data: employee }), 'GET /employees/e2': () => ({ data: mona }),
  });
  render(<App />);
  const box = await screen.findByRole('combobox', { name: /^Find an employee/ });
  expect(calls.some((c) => c.key === 'GET /employees')).toBe(false);
  await userEvent.type(box, 'zzz');
  expect(await screen.findByText('No employee matches')).toBeInTheDocument();
  await userEvent.clear(box);
  await userEvent.type(box, 'EMP');
  expect(await screen.findByText(/^7 more/)).toBeInTheDocument();
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('option')).toBeNull();
  await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
  expect(await screen.findByRole('heading', { name: 'Mona' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/employees/e2');
  expect(box).toHaveValue('');
  await userEvent.type(box, 'EMP');
  await userEvent.click(await screen.findByRole('option', { name: /Ahmed/ }));
  expect(await screen.findByRole('heading', { name: 'Ahmed' })).toBeInTheDocument();
});
