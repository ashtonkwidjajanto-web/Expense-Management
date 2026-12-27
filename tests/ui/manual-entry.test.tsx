// @vitest-environment jsdom
// Receipts without automatic reading: upload, type the details, save. Nothing waits on AI.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ReceiptWithExpense } from '@/data/receipts';
import { ToastProvider } from '@/components/ui/Toast';
import { ConflictError } from '@/lib/errors';
import { expense, field, renderPage, type } from './helpers';

const receipt = (patch = {}) => ({
  id: 'r1', user_id: 'me', storage_path: 'me/r1.png', file_name: 'r1.png', mime_type: 'image/png', size_bytes: 1, sha256: '',
  extraction_status: 'pending', extraction_error: null, extracted: null, extraction_started_at: null, created_at: '', updated_at: '',
  expense: null, ...patch,
}) as ReceiptWithExpense;

vi.mock('@/auth/AuthProvider', () => ({ useCurrentUser: () => ({ user: { id: 'me' }, profile: { role: 'member' } }) }));
vi.mock('@/features/receipts/ReceiptPreview', () => ({ ReceiptPreview: () => <p>Preview</p> }));
vi.mock('@/lib/files', async (original) => ({ ...(await original<object>()), sha256Hex: async () => 'hash' }));
vi.mock('@/data/expenses', () => ({ createExpense: vi.fn(async () => ({})), updateExpense: vi.fn(), getExpense: vi.fn(), deleteExpense: vi.fn() }));
vi.mock('@/data/receipts', () => ({
  startExtraction: vi.fn(async () => ({ status: 'completed' })), findDuplicateReceipt: vi.fn(async () => null),
  uploadReceipt: vi.fn(async () => receipt({ id: 'new' })), deleteReceipt: vi.fn(async () => {}), listReceipts: vi.fn(async () => [receipt()]),
}));

import { createExpense, updateExpense } from '@/data/expenses';
import { deleteReceipt, startExtraction } from '@/data/receipts';
import { ExpenseEditor } from '@/features/expenses/ExpenseEditor';
import { UploadDropzone } from '@/features/receipts/UploadDropzone';
import { ReceiptsPage } from '@/pages/ReceiptsPage';

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const file = () => new File(['x'], 'r1.png', { type: 'image/png' });

it('uploads without trying to read the receipt, and links to the form', async () => {
  render(<MemoryRouter><UploadDropzone ownerId="me" /></MemoryRouter>);
  fireEvent.change(document.querySelector('input[multiple]')!, { target: { files: [file()] } });
  const link = await screen.findByRole('link', { name: 'Enter details' });
  expect(link.getAttribute('href')).toBe('/receipts/new');
  expect(startExtraction).not.toHaveBeenCalled();
  expect(document.body.textContent).not.toMatch(/read|failed/i);
});

it('opens a receipt straight to a usable form that never waits or polls', async () => {
  vi.useFakeTimers();
  const reload = vi.fn(async () => {});
  renderPage(<ExpenseEditor expense={null} receipt={receipt()} reload={reload} returnTo="/expenses" />);
  expect(screen.getByText('Enter the details from the receipt, then save.')).toBeTruthy();
  expect(field('Currency').value).toBe('CAD');
  expect(screen.queryByText(/Waiting|Read receipt|hasn’t been read/)).toBeNull();
  await vi.advanceTimersByTimeAsync(30_000);
  expect(reload).not.toHaveBeenCalled();
});

it('saves the typed details as a reviewed expense linked to the receipt', async () => {
  renderPage(<ExpenseEditor expense={null} receipt={receipt()} reload={async () => {}} returnTo="/expenses" />);
  for (const [label, value] of [['Merchant', 'Steel Co'], ['Date', '2026-12-05'], ['Category', 'Other'], ['Factory', 'F1'], ['Total', '7.50']]) type(label, value);
  fireEvent.click(screen.getByRole('button', { name: 'Save expense' }));
  await screen.findByText('Expenses page');
  expect(createExpense).toHaveBeenCalledWith(expect.objectContaining({ merchant: 'Steel Co', factory: 'F1', total: 7.5, currency: 'CAD', receipt_id: 'r1' }));
});

it('lists a new receipt as needing details', async () => {
  render(<MemoryRouter><ReceiptsPageWithToast /></MemoryRouter>);
  expect(await screen.findByText('Needs details')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Enter details' })).toBeTruthy();
  expect(screen.queryByText('Reading')).toBeNull();
});

it('does not leave a stray receipt behind when attaching is refused', async () => {
  vi.mocked(updateExpense).mockRejectedValueOnce(new ConflictError('This expense changed since you opened it.'));
  renderPage(<ExpenseEditor expense={expense()} receipt={null} reload={async () => {}} returnTo="/expenses" />);
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [file()] } });
  await screen.findByText(/changed since you opened it/);
  await waitFor(() => expect(deleteReceipt).toHaveBeenCalledWith(expect.objectContaining({ id: 'new' })));
});

function ReceiptsPageWithToast() {
  return <ToastProvider><ReceiptsPage /></ToastProvider>;
}
