// @vitest-environment jsdom
// E4.1: typing survives when the expense or its receipt changes underneath the form.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExpenseWithRefs } from '@/types';
import { click, WithLists, expense, field, renderPage, type } from './helpers';

const server = vi.hoisted(() => ({ expense: null as unknown, receipt: null as unknown, offline: false }));
vi.mock('@/auth/AuthProvider', () => ({ useCurrentUser: () => ({ user: { id: 'me' }, profile: { role: 'member' } }) }));
// These cover receipts being read in the background, so reading is on here.
vi.mock('@/config/app', async (original) => ({ ...(await original<object>()), RECEIPT_READING: true }));
vi.mock('@/features/receipts/ReceiptPreview', () => ({ ReceiptPreview: () => <p>Preview</p> }));
vi.mock('@/data/expenses', () => ({
  getExpense: vi.fn(async () => {
    if (server.offline) throw new TypeError('Failed to fetch');
    return server.expense;
  }),
  getExpenseByReceipt: vi.fn(async () => {
    if (server.offline) throw new TypeError('Failed to fetch');
    return server.expense;
  }),
  updateExpense: vi.fn(async (_: unknown, patch: object) => {
    const now = server.expense as ExpenseWithRefs;
    return (server.expense = { ...now, ...patch, version: now.version + 1, updated_at: `t${now.version + 1}` });
  }),
  createExpense: vi.fn(),
  deleteExpense: vi.fn(),
}));
vi.mock('@/data/receipts', () => ({
  getReceipt: vi.fn(async () => server.receipt),
  uploadReceipt: vi.fn(async () => (server.receipt = receipt())),
  deleteReceipt: vi.fn(async () => {
    server.receipt = null;
    const now = server.expense as ExpenseWithRefs;
    server.expense = { ...now, receipt_id: null, version: now.version + 1, updated_at: 'removed' };
  }),
  startExtraction: vi.fn(async () => ({ status: 'failed' })),
}));

import { createExpense } from '@/data/expenses';
import { ExpenseForm } from '@/features/expenses/ExpenseForm';
import { ExpenseEditPage } from '@/pages/ExpenseEditPage';
import { ReceiptReviewPage } from '@/pages/ReceiptReviewPage';

const receipt = (patch = {}) => ({
  id: 'r1', user_id: 'me', storage_path: 'me/r1.png', file_name: 'r1.png', mime_type: 'image/png', size_bytes: 1, sha256: '',
  extraction_status: 'completed', extraction_error: null, extracted: null, extraction_started_at: null, created_at: '', updated_at: '', ...patch,
});
vi.mock('react-router-dom', async (original) => ({ ...(await original<object>()), useParams: () => ({ id: 'e1' }) }));

beforeEach(() => {
  window.scrollTo = vi.fn();
  Object.assign(server, { expense: expense(), receipt: null, offline: false });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const form = (initial: object, extracted: null | object = null, readOnly = false) => (
  <WithLists><ExpenseForm initial={initial} extracted={extracted as never} readOnly={readOnly} onSubmit={async () => {}} actions={() => null} /></WithLists>
);

describe('the form when saved values change', () => {
  it('keeps typed fields, updates untouched ones, and shows what was saved instead', () => {
    const view = render(form(expense()));
    type('Merchant', 'My correction');
    view.rerender(form(expense({ merchant: 'Other name', total: 12.2 })));
    expect(field('Merchant').value).toBe('My correction');
    expect(field('Total').value).toBe('12.20');
    expect(screen.getByText('Latest saved: Other name')).toBeTruthy();
  });
  it('lets typing win over scanned values and shows the scanned value underneath', () => {
    const view = render(form({}));
    type('Total', '99');
    const scanned = { merchant: 'Scanned Shop', total: 55.2, currency: 'USD' };
    view.rerender(form(expense({ ...scanned, reviewed: false }), scanned));
    expect(field('Total').value).toBe('99');
    expect(screen.getByText('Read from receipt: 55.20')).toBeTruthy();
    expect(field('Merchant').value).toBe('Scanned Shop');
    expect(field('Currency').value).toBe('USD');
  });
  it('treats a field the user cleared as an edit', () => {
    const view = render(form(expense({ notes: 'old' })));
    type('Notes (optional)', '');
    view.rerender(form(expense({ notes: 'newer', updated_at: 't2' })));
    expect(field('Notes (optional)').value).toBe('');
  });
  it('shows the saved values, not leftover typing, once the expense is locked', () => {
    const view = render(form(expense()));
    type('Total', '999');
    view.rerender(form(expense(), null, true));
    expect(field('Total').value).toBe('10.00');
  });
});

describe('the expense page', () => {
  const attach = (container: ParentNode = document) =>
    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [new File(['x'], 'r1.png', { type: 'image/png' })] } });

  it('keeps typing when a receipt is attached and when it is removed', async () => {
    renderPage(<ExpenseEditPage />);
    await screen.findByLabelText('Merchant');
    type('Notes (optional)', 'typed');
    attach();
    await screen.findByText('Receipt attached');
    await screen.findByText('Preview');
    expect(field('Notes (optional)').value).toBe('typed');

    click('Remove');
    click('Remove receipt');
    await screen.findByText('No receipt attached.');
    expect(field('Notes (optional)').value).toBe('typed');
  });
  it('still warns before leaving after a receipt was attached', async () => {
    const router = renderPage(<ExpenseEditPage />);
    await screen.findByLabelText('Merchant');
    type('Notes (optional)', 'typed');
    attach();
    await screen.findByText('Preview');
    fireEvent.click(screen.getByText('Reports menu'));
    await screen.findByText('Leave without saving?');
    click('Keep editing');
    expect(router.state.location.pathname).toBe('/form');
    expect(field('Notes (optional)').value).toBe('typed');
  });
  it('keeps typing when a background refresh fails', async () => {
    Object.assign(server, { receipt: receipt({ extraction_status: 'processing' }) });
    renderPage(<ReceiptReviewPage />);
    await screen.findByLabelText('Merchant');
    type('Notes (optional)', 'typed');
    server.offline = true;
    const { getExpense } = await import('@/data/expenses');
    const calls = vi.mocked(getExpense).mock.calls.length;
    await waitFor(() => expect(vi.mocked(getExpense).mock.calls.length).toBeGreaterThan(calls), { timeout: 5000 });
    await new Promise((r) => setTimeout(r, 50));
    expect(field('Notes (optional)').value).toBe('typed');
  }, 8000);
  it('recovers when reading finished and created the expense just before saving', async () => {
    Object.assign(server, { expense: null, receipt: receipt() });
    renderPage(<ReceiptReviewPage />);
    await screen.findByLabelText('Merchant');
    for (const [label, value] of [['Merchant', 'Mine'], ['Date', '2026-12-05'], ['Category', 'Other'], ['Factory', 'F1'], ['Total', '7'], ['Currency', 'CAD']]) type(label, value);
    vi.mocked(createExpense).mockImplementationOnce(async () => {
      server.expense = expense({ merchant: 'Scanned', tax: 1, reviewed: false });
      throw { code: '23505' };
    });
    click(/save/i);
    await waitFor(() => expect(field('Tax').value).toBe('1.00'));
    expect(field('Merchant').value).toBe('Mine');
  });
});
