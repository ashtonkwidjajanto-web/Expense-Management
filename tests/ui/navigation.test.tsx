// @vitest-environment jsdom
// E4: leaving a form with unsaved typing asks first.
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ExpenseForm } from '@/features/expenses/ExpenseForm';
import { clearUnsavedChanges, hasUnsavedChanges } from '@/lib/unsaved';
import { click, expense, field, renderPage, type } from './helpers';

afterEach(cleanup);
const page = () => renderPage(<ExpenseForm initial={expense()} onSubmit={async () => {}} actions={() => null} />);
const menu = () => fireEvent.click(screen.getByText('Reports menu'));

it('asks before following a menu link, and keeps typing if the user stays', async () => {
  const router = page();
  type('Merchant', 'typed');
  menu();
  await screen.findByText('Leave without saving?');
  click('Keep editing');
  expect(router.state.location.pathname).toBe('/form');
  expect(field('Merchant').value).toBe('typed');
});
it('asks before going back', async () => {
  const router = page();
  type('Merchant', 'typed');
  await act(() => router.navigate(-1));
  await screen.findByText('Leave without saving?');
  expect(field('Merchant').value).toBe('typed');
});
it('goes to the chosen page after discarding, and stops tracking the form', async () => {
  page();
  type('Merchant', 'typed');
  menu();
  await screen.findByText('Leave without saving?');
  click('Discard changes');
  await screen.findByText('Reports page');
  expect(hasUnsavedChanges()).toBe(false);
});
it('does not ask for an untouched form, or once typing is undone or saved', async () => {
  page();
  type('Merchant', 'typed');
  type('Merchant', 'Cafe');
  expect(hasUnsavedChanges()).toBe(false);
  type('Merchant', 'typed');
  clearUnsavedChanges(); // what a successful save does
  menu();
  await screen.findByText('Reports page');
});
it('asks the browser to warn before a refresh or closed tab', () => {
  page();
  const refresh = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  expect(refresh()).toBe(false);
  type('Merchant', 'typed');
  expect(refresh()).toBe(true);
});
