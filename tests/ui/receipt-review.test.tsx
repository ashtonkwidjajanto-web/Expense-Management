// @vitest-environment jsdom
// Removing or replacing the receipt from /receipts/:id must not lose the form. The
// stand-in server deletes receipts for real and refuses saves from an old version.
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConflictError } from '@/lib/errors';
import { hasUnsavedChanges } from '@/lib/unsaved';
import type { ExpenseWithRefs } from '@/types';
import { click, expense, field, renderPage, type } from './helpers';

const db = vi.hoisted(() => ({
  expense: null as ExpenseWithRefs | null,
  receipts: new Map<string, { id: string }>(),
  creates: 0,
  offline: false,
}));
const receipt = vi.hoisted(() => (id: string) => ({
  id, user_id: 'me', storage_path: `me/${id}.png`, file_name: `${id}.png`, mime_type: 'image/png', size_bytes: 1, sha256: '',
  extraction_status: 'pending', extraction_error: null, extracted: null, extraction_started_at: null, created_at: '2026-12-05T00:00:00Z', updated_at: '',
}));
const read = vi.hoisted(() => <T,>(get: () => T) => async () => {
  if (db.offline) throw new TypeError('Failed to fetch');
  return get();
});

vi.mock('react-router-dom', async (original) => ({ ...(await original<object>()), useParams: () => ({ id: 'r1' }) }));
vi.mock('@/auth/AuthProvider', () => ({ useCurrentUser: () => ({ user: { id: 'me' }, profile: { role: 'member' } }) }));
vi.mock('@/features/receipts/ReceiptPreview', () => ({ ReceiptPreview: ({ receipt: r }: { receipt: { id: string } }) => <p>Preview {r.id}</p> }));
vi.mock('@/data/expenses', () => ({
  getExpense: (id: string) => read(() => (db.expense?.id === id ? db.expense : null))(),
  getExpenseByReceipt: (id: string) => read(() => (db.expense?.receipt_id === id ? db.expense : null))(),
  updateExpense: async ({ id, version }: ExpenseWithRefs, patch: object) => {
    if (db.expense?.id !== id || db.expense.version !== version) throw new ConflictError('This expense changed since you opened it. Nothing was saved.');
    return (db.expense = { ...db.expense, ...patch, version: version + 1 });
  },
  createExpense: async () => void (db.creates += 1),
  deleteExpense: vi.fn(),
}));
vi.mock('@/data/receipts', () => ({
  getReceipt: (id: string) => read(() => db.receipts.get(id) ?? null)(),
  uploadReceipt: async () => {
    db.receipts.set('r2', receipt('r2'));
    return receipt('r2');
  },
  deleteReceipt: async ({ id }: { id: string }) => {
    db.receipts.delete(id);
    // Like the database: the link is cleared, which is a new version of the expense
    if (db.expense?.receipt_id === id) db.expense = { ...db.expense, receipt_id: null, version: db.expense.version + 1 };
  },
  startExtraction: vi.fn(),
}));

import { ReceiptReviewPage } from '@/pages/ReceiptReviewPage';

beforeEach(() => {
  window.scrollTo = vi.fn();
  Object.assign(db, { expense: expense({ receipt_id: 'r1' }), receipts: new Map([['r1', receipt('r1')]]), creates: 0, offline: false });
});
afterEach(cleanup);

async function openAndType() {
  const router = renderPage(<ReceiptReviewPage />);
  await screen.findByText('Preview r1');
  type('Merchant', 'Corrected name');
  type('Notes (optional)', 'typed');
  return router;
}
async function remove() {
  click('Remove');
  click('Remove receipt');
  await screen.findByText('Receipt removed');
  await screen.findByText('No receipt attached.');
}
async function replace() {
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [new File(['x'], 'r2.png', { type: 'image/png' })] } });
  await screen.findByText('Receipt replaced');
  await screen.findByText('Preview r2');
}

describe.each([
  ['removing', remove, null],
  ['replacing', replace, 'r2'],
] as const)('%s the receipt', (_name, change, receiptAfter) => {
  it('keeps corrections, which can then be saved to the same expense', async () => {
    await openAndType();
    await change();
    expect(field('Merchant').value).toBe('Corrected name');
    expect(field('Notes (optional)').value).toBe('typed');

    click(/save/i);
    await waitFor(() => expect(hasUnsavedChanges()).toBe(false));
    expect(db.expense).toMatchObject({ id: 'e1', merchant: 'Corrected name', notes: 'typed', receipt_id: receiptAfter, reviewed: true });
    expect(db.creates).toBe(0);
  });
  it('still warns before leaving', async () => {
    const router = await openAndType();
    await change();
    fireEvent.click(screen.getByText('Reports menu'));
    await screen.findByText('Leave without saving?');
    click('Keep editing');
    expect(router.state.location.pathname).toBe('/form');
    expect(field('Merchant').value).toBe('Corrected name');
  });
  it('still refuses to overwrite a change made elsewhere afterwards', async () => {
    await openAndType();
    await change();
    db.expense = { ...db.expense!, total: 12.2, version: db.expense!.version + 1 };
    click(/save/i);
    await screen.findByText('This expense changed since you opened it');
    expect(db.expense).toMatchObject({ total: 12.2, merchant: 'Cafe' });
    click('Load latest and keep my edits');
    await waitFor(() => expect(field('Total').value).toBe('12.20'));
    expect(field('Merchant').value).toBe('Corrected name');
  });
});

it('can remove a receipt, attach another, and save', async () => {
  await openAndType();
  await remove();
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [new File(['x'], 'r2.png', { type: 'image/png' })] } });
  await screen.findByText('Preview r2');
  click(/save/i);
  await waitFor(() => expect(db.expense).toMatchObject({ id: 'e1', merchant: 'Corrected name', receipt_id: 'r2' }));
});

it('does not turn the form into a new expense if the expense was deleted elsewhere', async () => {
  await openAndType();
  db.expense = null; // deleted in another tab
  click('Remove');
  click('Remove receipt');
  await screen.findByText('Receipt removed');
  await act(() => new Promise((r) => setTimeout(r, 20)));
  expect(field('Merchant').value).toBe('Corrected name');
  click(/save/i);
  await screen.findByText('This expense was deleted');
  expect(db.creates).toBe(0);
});

it('says so when the receipt itself does not exist', async () => {
  db.receipts.clear();
  db.expense = null;
  renderPage(<ReceiptReviewPage />);
  expect(await screen.findByText('Receipt not found')).toBeTruthy();
});
