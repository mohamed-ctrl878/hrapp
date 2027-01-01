import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, expect, it, vi } from 'vitest';
import { EntityForm } from '../components/form';
import i18n from '../i18n';
import { employeeSource } from '../lib/options';
import { list, mockApi } from './mock-api';

beforeAll(async () => void (await i18n.changeLanguage('en')));
const people = Array.from({ length: 150 }, (_, i) => ({ id: `e${i}`, code: `E${i}`, name: `Person ${i}` }));
const show = (employees: typeof people, initial = {}) => {
  const onSubmit = vi.fn(async () => undefined);
  const calls = mockApi({
    'GET /employees': (_b, url) => list(employees.filter((p) => p.name.includes(url.searchParams.get('search') ?? '')).slice(0, 100)),
    'GET /employees/e149': () => ({ data: people[149] }),
  });
  render(<QueryClientProvider client={new QueryClient()}><EntityForm fields={[{ name: 'employeeId', label: 'Employee', type: 'select', required: true, source: employeeSource }]} initial={initial} onSubmit={onSubmit} /></QueryClientProvider>);
  return { onSubmit, calls };
};

it('reaches employees beyond the first page by searching', async () => {
  const { onSubmit } = show(people);
  await userEvent.type(await screen.findByLabelText('Search: Employee'), 'Person 142');
  await userEvent.selectOptions(screen.getByLabelText(/^Employee/), await screen.findByText(/Person 142/));
  await userEvent.clear(screen.getByLabelText('Search: Employee'));
  // the choice stays although the first page does not contain it
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(onSubmit).toHaveBeenCalledWith({ employeeId: 'e142' });
});

it('shows a stored choice that is not on the first page', async () => {
  show(people, { employeeId: 'e149' });
  expect(await screen.findByText(/Person 149/)).toBeInTheDocument();
  expect(screen.getByLabelText(/^Employee/)).toHaveValue('e149');
});

it('has no search box when everyone fits', async () => {
  show(people.slice(0, 5));
  await screen.findByRole('option', { name: /Person 4/ });
  expect(screen.queryByRole('searchbox')).toBeNull();
});
