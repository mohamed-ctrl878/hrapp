import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { App } from '../App';
import { errorResponse, list, mockApi, session } from './mock-api';

const totals = { employees: 1, earnings: '9500', deductions: '800', net: '8700' };
const payslip = {
  id: 'ps', earnings: '9500', deductions: '800', net: '8700', shortfall: '0', run: { month: '2026-02-01' }, branch: { id: 'b', name: 'Cairo' },
  employee: { id: 'e1', code: 'E1', name: 'Ali', position: null, department: null },
  lines: [{ kind: 'BASE', amount: 9000 }, { kind: 'ALLOWANCE', amount: 500, label: 'سكن', labelEn: 'Housing' }, { kind: 'ABSENCE', amount: 300, quantity: 1 }, { kind: 'ADVANCE', amount: 500 }],
};

it('calculates, explains, and locks a month', async () => {
  window.history.pushState({}, '', '/payroll/r1');
  let status = 'DRAFT', outdated = true;
  const calls = mockApi({
    'POST /auth/refresh': () => session({ 'payroll.manage': 'all' }),
    'GET /payroll/runs/r1': () => ({ data: { id: 'r1', month: '2026-02-01', status, totals } }),
    'GET /payroll/runs/r1/payslips': () => list(status === 'DRAFT' ? [] : [payslip]),
    'POST /payroll/runs/r1/process': () => { status = 'PROCESSED'; return { data: { withoutSalary: [{ id: 'e2', code: 'E2', name: 'Mona' }] } }; },
    'POST /payroll/runs/r1/lock': () => { if (outdated) { outdated = false; return errorResponse(409, 'RUN_OUTDATED'); } status = 'LOCKED'; return { data: {} }; },
  });
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'Calculate' }));
  expect(await screen.findByRole('link', { name: 'Mona' })).toHaveAttribute('href', '/employees/e2?tab=salary');
  await userEvent.click(await screen.findByRole('button', { name: 'View payslip' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByText('Housing')).toBeInTheDocument();
  expect(dialog.getByText(/Absence \(days: 1\)/)).toBeInTheDocument();
  expect(dialog.getByText('8,700.00')).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Close' }));

  const lock = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Approve and lock' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Approve and lock' }));
  };
  await lock();
  expect(await screen.findByText(/Data changed since the last calculation/)).toBeInTheDocument();
  await lock();
  await screen.findByText('Locked');
  expect(screen.queryByRole('button', { name: /Calculate|Delete|lock/ })).toBeNull();
  expect(calls.filter((c) => c.key === 'POST /payroll/runs/r1/lock')).toHaveLength(2);
});
