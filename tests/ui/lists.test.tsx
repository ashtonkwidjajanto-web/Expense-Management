// @vitest-environment jsdom
// Stage 3: one category and one factory per expense, managed by administrators.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { click, expense, field, testLists, type, WithLists } from './helpers';

vi.mock('@/data/lists', () => ({ loadList: vi.fn(), addListItem: vi.fn(async () => {}), updateListItem: vi.fn(async () => {}) }));
import { addListItem, updateListItem } from '@/data/lists';
import { ExpenseForm } from '@/features/expenses/ExpenseForm';
import { ListManager } from '@/features/lists/ListManager';

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);
const options = (label: string) => within(field(label)).getAllByRole('option').map((o) => o.textContent);
const form = (initial: object, onSubmit = vi.fn(async () => {}), lists = testLists) => {
  render(<WithLists lists={lists}><ExpenseForm initial={initial} onSubmit={onSubmit} actions={() => <button type="submit">Save</button>} /></WithLists>);
  return onSubmit;
};

it('offers only entries in use, by their current names', () => {
  form({});
  expect(options('Factory')).toEqual(['Choose…', 'Surrey Plant', 'F2']);
  expect(options('Category')).toEqual(['Choose…', 'Meals', 'Materials', 'Other']);
});
it('keeps an entry that was turned off on the expense that already uses it', () => {
  form(expense({ factory: 'F3', category: 'Travel' }));
  expect(field('Factory').value).toBe('F3');
  expect(options('Factory')).toContain('Old Plant (no longer used)');
  expect(options('Category')).toContain('Travel (no longer used)');
});
it('requires both before saving, and saves codes rather than names', async () => {
  const save = form(expense({ factory: null, category: null }));
  click('Save');
  expect(screen.getByText('Choose a factory')).toBeTruthy();
  expect(screen.getByText('Choose a category')).toBeTruthy();
  expect(save).not.toHaveBeenCalled();
  type('Factory', 'F1');
  type('Category', 'Materials');
  expect(screen.getByText('Raw materials')).toBeTruthy(); // the description helps people choose
  click('Save');
  await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ factory: 'F1', category: 'Materials' })));
});
it('keeps saved choices and offers a retry when the lists cannot load', () => {
  const reload = vi.fn(async () => {});
  form(expense(), undefined, { ...testLists, categories: [], factories: [], ready: false, error: 'Reference: 42P01', reload });
  expect(field('Factory').value).toBe('F1');
  click('Try again');
  expect(reload).toHaveBeenCalled();
});

const manager = () => render(<WithLists><ToastProvider><ListManager list="factories" title="Factories" singular="factory" example="" /></ToastProvider></WithLists>);
it('renames without changing the code', async () => {
  manager();
  click('Edit Surrey Plant');
  type('Name', 'Surrey North');
  click('Save');
  await waitFor(() => expect(updateListItem).toHaveBeenCalledWith('factories', 'F1', { name: 'Surrey North', description: '' }));
});
it('turns entries off instead of deleting them', async () => {
  manager();
  click('Turn off F2');
  await waitFor(() => expect(updateListItem).toHaveBeenCalledWith('factories', 'F2', { active: false }));
  expect(screen.queryByRole('button', { name: /delete/i })).toBeNull();
});
it('gives a new entry its own code even if an old one has that name as its code', async () => {
  manager();
  click('Add factory');
  type('Name', 'F1');
  click('Save');
  await waitFor(() => expect(addListItem).toHaveBeenCalledWith('factories', { code: 'F1 (2)', name: 'F1', description: '' }));
});
it('explains a duplicate name', async () => {
  vi.mocked(addListItem).mockRejectedValueOnce({ code: '23505' });
  manager();
  click('Add factory');
  fireEvent.change(field('Name'), { target: { value: 'surrey plant' } });
  click('Save');
  expect(await screen.findByText('There’s already a factory with that name.')).toBeTruthy();
});
