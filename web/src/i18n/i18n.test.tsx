import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { App } from '../App';

it('starts in Arabic RTL and switches to English LTR', async () => {
  render(<App />);
  expect(document.documentElement).toHaveAttribute('dir', 'rtl');
  await userEvent.click(screen.getByRole('button', { name: 'English' }));
  expect(document.documentElement).toHaveAttribute('dir', 'ltr');
  expect(localStorage.getItem('hrms.language')).toBe('en');
  await userEvent.click(screen.getByRole('button', { name: 'العربية' }));
  expect(document.documentElement).toHaveAttribute('lang', 'ar');
});
