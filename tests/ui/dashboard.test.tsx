// @vitest-environment jsdom
// One failed section must not hide the others, and failures must never look like zero.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { expense, WithLists } from './helpers';

vi.mock('@/auth/AuthProvider', () => ({ useCurrentUser: () => ({ user: { id: 'me' }, profile: { full_name: 'Sam', role: 'member' } }) }));
vi.mock('@/data/expenses', () => ({ listExpenses: vi.fn() }));
vi.mock('@/data/receipts', () => ({ listReceipts: vi.fn(), findDuplicateReceipt: vi.fn(), startExtraction: vi.fn(), uploadReceipt: vi.fn() }));
vi.mock('@/data/reports', () => ({ listReports: vi.fn(), listReportTotals: vi.fn() }));

import { listExpenses } from '@/data/expenses';
import { listReceipts } from '@/data/receipts';
import { listReports, listReportTotals } from '@/data/reports';
import { DashboardPage } from '@/pages/DashboardPage';

const missingColumn = { code: '42703', message: 'column profiles.email does not exist' };
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(listExpenses).mockResolvedValue([expense({ merchant: 'Loose Co', total: 8 }), expense({ id: 'e2', merchant: 'Check Me', reviewed: false })]);
  vi.mocked(listReceipts).mockResolvedValue([{ id: 'r1', file_name: 'scan.png', extraction_status: 'pending', expense: null }] as never);
  vi.mocked(listReports).mockResolvedValue([{ id: 'p1', name: 'December', status: 'draft' }] as never);
  vi.mocked(listReportTotals).mockResolvedValue({ p1: [{ currency: 'CAD', total: 12.2, count: 1 }] });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const open = async () => {
  render(<WithLists><MemoryRouter><DashboardPage /></MemoryRouter></WithLists>);
  await screen.findByText('Recent reports');
  await vi.waitFor(() => expect(screen.queryAllByText('Loading…')).toHaveLength(0));
};
const section = (title: RegExp) => within(screen.getByRole('heading', { name: title }).closest('section')!);

it('shows everything when all is well', async () => {
  await open();
  expect(section(/^To review \(2\)/).getByText('scan.png')).toBeTruthy();
  expect(section(/^Not in a report \(1\)/).getByText('Loose Co')).toBeTruthy();
  expect(section(/Recent reports/).getByText('$12.20')).toBeTruthy();
});

it('keeps expenses and reports usable when receipts fail', async () => {
  vi.mocked(listReceipts).mockRejectedValue(missingColumn);
  await open();
  const review = section(/^To review$/); // no count, because it would be incomplete
  expect(review.getByText(/Receipts couldn’t be loaded/)).toBeTruthy();
  expect(review.getByText('Check Me')).toBeTruthy();
  expect(section(/Not in a report/).getByText('Loose Co')).toBeTruthy();
  expect(section(/Recent reports/).getByText('December')).toBeTruthy();
});

it('keeps receipts and reports usable when expenses fail', async () => {
  vi.mocked(listExpenses).mockRejectedValue(missingColumn);
  await open();
  expect(section(/^To review$/).getByText('scan.png')).toBeTruthy();
  expect(section(/^Not in a report$/).queryByText(/Every reviewed expense/)).toBeNull();
  expect(section(/Recent reports/).getByText('December')).toBeTruthy();
});

it('says totals are unavailable instead of showing none', async () => {
  vi.mocked(listReportTotals).mockRejectedValue(missingColumn);
  await open();
  const reports = section(/Recent reports/);
  expect(reports.getByText('December')).toBeTruthy();
  expect(reports.getByText('Total unavailable')).toBeTruthy();
  expect(reports.queryByText('No expenses')).toBeNull();
});

it('retries only the totals when they were the only thing that failed', async () => {
  vi.mocked(listReportTotals).mockRejectedValueOnce(missingColumn);
  await open();
  const reports = section(/Recent reports/);
  expect(reports.getByText(/Report totals couldn’t be loaded. Reference: 42703/)).toBeTruthy();
  const calls = vi.mocked(listReports).mock.calls.length;
  fireEvent.click(reports.getByRole('button', { name: 'Try again' }));
  expect(await reports.findByText('$12.20')).toBeTruthy();
  expect(reports.queryByText('Total unavailable')).toBeNull();
  expect(vi.mocked(listReports).mock.calls.length).toBe(calls);
});

it('retries only the failed section', async () => {
  vi.mocked(listReports).mockRejectedValueOnce(missingColumn);
  await open();
  const calls = vi.mocked(listExpenses).mock.calls.length;
  fireEvent.click(section(/Recent reports/).getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('December')).toBeTruthy();
  expect(vi.mocked(listExpenses).mock.calls.length).toBe(calls);
});

it('gives a reference code to report, without exposing database details', async () => {
  vi.mocked(listReports).mockRejectedValue(missingColumn);
  await open();
  expect(section(/Recent reports/).getByText(/Reference: 42703/)).toBeTruthy();
  expect(document.body.textContent).not.toMatch(/profiles\.email/);
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/profiles\.email/);
});
