import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { App } from '../App';
import { errorResponse, list, mockApi, session } from './mock-api';

const report = {
  title: 'Daily attendance', subtitle: 'From 2026-01-01', total: 250, totals: { worked: 930 },
  columns: [{ key: 'name', label: 'Name', type: 'text' }, { key: 'worked', label: 'Hours worked', type: 'minutes' }], rows: [{ name: 'Ali', worked: 480 }, { name: 'Mona', worked: 450 }],
};

it('previews with totals, and exports what the filters say', async () => {
  window.history.pushState({}, '', '/reports');
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'reports.read': 'all', 'payroll.manage': 'all' }), 'GET /branch-options': () => list([]), 'GET /employees': () => list([]),
    'GET /reports/attendance': (_b, url) => (url.searchParams.get('format') === 'pdf' ? errorResponse(400, 'PDF_TOO_LARGE') : { data: report }),
  });
  render(<App />);
  const section = within(await screen.findByRole('region', { name: 'Daily attendance' }));
  expect(section.getByText('15:30')).toBeInTheDocument();
  expect(section.getByText(/first 2 of 250 rows/)).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Group by'), 'employee');
  await userEvent.click(screen.getByRole('button', { name: 'Excel' }));
  await expect.poll(() => click.mock.calls.length).toBe(1);
  const exported = calls.find((c) => c.url.searchParams.get('format') === 'xlsx')!;
  expect(Object.fromEntries(exported.url.searchParams)).toMatchObject({ groupBy: 'employee', lang: 'en' });
  await userEvent.click(screen.getByRole('button', { name: 'PDF' }));
  expect(await screen.findByText(/A PDF holds up to 3,000 rows/)).toBeInTheDocument();
});

it('offers employees their own reports only', async () => {
  window.history.pushState({}, '', '/reports');
  mockApi({ 'POST /auth/refresh': () => session({ 'reports.read': 'self' }, 'EMPLOYEE'), 'GET /reports/attendance': () => ({ data: report }) });
  render(<App />);
  await screen.findByText('Ali');
  expect(screen.queryByLabelText('Branch')).toBeNull();
  expect(screen.queryByLabelText('Employee')).toBeNull();
  expect(screen.queryByRole('tab', { name: 'Payroll' })).toBeNull();
});

it('emails several reports, starting from the filters on screen', async () => {
  window.history.pushState({}, '', '/reports?tab=lateness');
  let refuse = true;
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'reports.read': 'all', 'reports.email': 'all', 'payroll.manage': 'all' }), 'GET /branch-options': () => list([{ id: 'b1', name: 'Cairo' }]), 'GET /employees': () => list([]),
    'GET /reports/lateness': () => ({ data: report }), 'POST /reports/email': () => (refuse ? errorResponse(409, 'MAIL_NOT_CONFIGURED') : { data: { sent: 2, reports: 2 } }),
  });
  render(<App />);
  await screen.findByRole('option', { name: 'Cairo' });
  await userEvent.selectOptions(screen.getByLabelText('Branch'), 'b1');
  await userEvent.click(screen.getByRole('button', { name: 'Send by email' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByRole('checkbox', { name: 'Lateness' })).toBeChecked();
  expect(dialog.queryByLabelText(/^Payroll month/)).toBeNull();
  await userEvent.click(dialog.getByRole('checkbox', { name: 'Payroll' }));
  expect(dialog.getByLabelText(/^Payroll month/)).toBeInTheDocument();
  await userEvent.type(dialog.getByLabelText(/^Recipient email/), 'a@x.co, b@x.co');
  await userEvent.click(dialog.getByRole('button', { name: 'Send' }));
  expect(await dialog.findByText(/Email is not set up yet/)).toBeInTheDocument();
  refuse = false;
  await userEvent.click(dialog.getByRole('button', { name: 'Send' }));
  await screen.findByText('Message sent. Reports: 2, recipients: 2');
  const sent = calls.filter((c) => c.key === 'POST /reports/email').at(-1)!.body as { filters: object };
  expect(sent).toMatchObject({ to: ['a@x.co', 'b@x.co'], reports: ['lateness', 'payroll'], format: 'xlsx', filters: { branchId: 'b1', to: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) } });
  expect(sent.filters).not.toHaveProperty('groupBy');
});
