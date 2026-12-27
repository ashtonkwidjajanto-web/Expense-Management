import { describe, expect, it } from 'vitest';
import { buildReportCsv, csvCell, REPORT_CSV_HEADERS } from '@/lib/csv';
import { errorMessage } from '@/lib/errors';
import { validateReceiptFile } from '@/lib/files';
import { amountProblem, parseAmountInput, totalsByCurrency } from '@/lib/money';
import { expenseSchema, reportSchema } from '@/lib/validation';
import { DEFAULT_FILTERS, NO_FACTORY, filterExpenses, sortExpenses } from '@/features/expenses/filtering';
import type { ExpenseWithRefs } from '@/types';

const names = { categoryName: (c: string | null) => c ?? '', factoryName: (c: string | null) => (c === 'F1' ? 'Surrey Plant' : (c ?? '')) };
const expense = (patch: Partial<ExpenseWithRefs> = {}): ExpenseWithRefs => ({
  id: 'e1', version: 1, user_id: 'u1', receipt_id: null, report_id: null, merchant: 'Cafe', transaction_date: '2026-01-02',
  currency: 'CAD', subtotal: 10, tax: 1, tip: null, discount: null, total: 11, category: 'Meals', factory: 'F1',
  business_purpose: null, notes: null, mismatch_reason: null, reviewed: true, created_at: '', updated_at: '', report: null, ...patch,
});

describe('totals', () => {
  it('adds without floating-point drift', () => {
    const list = Array.from({ length: 10 }, () => ({ currency: 'CAD', total: 0.1 }));
    expect(totalsByCurrency(list)).toEqual([{ currency: 'CAD', total: 1, count: 10 }]);
  });
  it('keeps currencies apart and skips incomplete expenses', () => {
    expect(
      totalsByCurrency([
        { currency: 'USD', total: 5 }, { currency: 'CAD', total: 7.1 }, { currency: 'CAD', total: 113 },
        { currency: null, total: 9 }, { currency: 'USD', total: null },
      ]),
    ).toEqual([{ currency: 'CAD', total: 120.1, count: 2 }, { currency: 'USD', total: 5, count: 1 }]);
  });
  it('explains what is wrong with an amount', () => {
    expect(amountProblem('12.50')).toBeNull();
    expect(amountProblem('-5')).toMatch(/negative/);
    expect(amountProblem('12.345')).toMatch(/2 decimal/);
  });
  it('parses typed amounts', () => {
    expect(parseAmountInput('1,234.50')).toBe(1234.5);
    expect(parseAmountInput(' ')).toBeNull();
    for (const bad of ['abc', '-5', '1.234', '1e5']) expect(parseAmountInput(bad)).toBeNaN();
  });
});

describe('CSV export', () => {
  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', '\r=1'])('neutralises formula %j', (v) => {
    expect(csvCell(v).replace(/^"/, '')).toMatch(/^'/);
  });
  it('neutralises formulas hidden behind leading spaces', () => {
    expect(csvCell('  =1+1').replace(/^"/, '')).toMatch(/^'/);
  });
  it('quotes commas, quotes and new lines', () => {
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(csvCell('a\nb')).toBe('"a\nb"');
  });
  it('writes the required columns in order', () => {
    const [head, row] = buildReportCsv({ name: 'Trip', status: 'draft', period_start: '2026-01-01', period_end: '2026-01-31' }, 'Maria', [expense({ merchant: '=HYPERLINK("x")', notes: 'n' })], names).split('\r\n');
    expect(head).toBe(REPORT_CSV_HEADERS.join(','));
    expect(row).toBe('Trip,Maria,2026-01-02,"\'=HYPERLINK(""x"")",Meals,n,10.00,1.00,,,11.00,CAD,e1,draft,2026-01-01,2026-01-31,,Surrey Plant');
  });
});

describe('validation', () => {
  const ok = {
    merchant: 'Cafe', transaction_date: '2026-01-02', currency: 'cad', subtotal: null, tax: null, tip: null,
    discount: null, total: 11, category: 'Meals', factory: 'F1', business_purpose: null, notes: null, mismatch_reason: null,
  };
  it('requires the fields a report needs', () => {
    expect(expenseSchema.safeParse(ok).success).toBe(true);
    for (const patch of [{ merchant: ' ' }, { total: null }, { category: '' }, { factory: '' }, { transaction_date: '' }, { currency: 'C' }]) {
      expect(expenseSchema.safeParse({ ...ok, ...patch }).success).toBe(false);
    }
  });
  it('requires a reason when the amounts do not add up', () => {
    const parts = { ...ok, subtotal: 10, tax: 1.2, tip: 2, discount: 1 };
    const passes = (patch: object) => expenseSchema.safeParse({ ...parts, ...patch }).success;
    expect(passes({ total: 12.2 })).toBe(true);
    expect(passes({ total: 12.21 })).toBe(true);
    expect(passes({ total: 99 })).toBe(false);
    expect(passes({ total: 99, mismatch_reason: 'Deposit' })).toBe(true);
    expect(passes({ total: 99, subtotal: null })).toBe(true);
  });
  it('rejects a period that ends before it starts', () => {
    const r = { name: 'R', description: null, period_start: '2026-02-01', period_end: '2026-01-01' };
    expect(reportSchema.safeParse(r).success).toBe(false);
  });
  it('checks receipt type and size', () => {
    expect(validateReceiptFile({ name: 'a.JPG', type: '', size: 10 })).toBeNull();
    expect(validateReceiptFile({ name: 'a.exe', type: '', size: 10 })).toMatch(/JPG, PNG and PDF/);
    expect(validateReceiptFile({ name: 'a.pdf', type: 'application/pdf', size: 11 * 1024 * 1024 })).toMatch(/10 MB/);
  });
});

describe('expense table', () => {
  const list = [
    expense({ id: 'a', total: 9 }),
    expense({ id: 'b', total: 100, reviewed: false, merchant: 'Hotel', report_id: 'r' }),
    expense({ id: 'c', total: null }),
  ];
  const ids = (l: ExpenseWithRefs[]) => l.map((e) => e.id).join('');
  it('filters', () => {
    expect(ids(filterExpenses(list, { ...DEFAULT_FILTERS, search: 'hot' }, names))).toBe('b');
    expect(ids(filterExpenses(list, { ...DEFAULT_FILTERS, search: 'surrey' }, names))).toBe('abc');
    expect(ids(filterExpenses([...list, expense({ id: 'd', factory: null })], { ...DEFAULT_FILTERS, factory: NO_FACTORY }, names))).toBe('d');
    expect(ids(filterExpenses(list, { ...DEFAULT_FILTERS, review: 'needs_review' }, names))).toBe('b');
    expect(ids(filterExpenses(list, { ...DEFAULT_FILTERS, assignment: 'unassigned' }, names))).toBe('ac');
  });
  it('sorts amounts as numbers, with blanks last', () => {
    expect(ids(sortExpenses(list, 'total', 'asc', names))).toBe('abc');
    expect(ids(sortExpenses(list, 'total', 'desc', names))).toBe('bac');
  });
});

it('shows our own messages but hides raw database errors', () => {
  expect(errorMessage(new Error('Extraction is already running.'))).toBe('Extraction is already running.');
  expect(errorMessage({ code: 'P0001', message: 'Administrators only' })).toBe('Administrators only');
  expect(errorMessage({ code: '42501', message: 'permission denied for table profiles' })).toMatch(/do not have permission/);
  expect(errorMessage({ code: 'XX000', message: 'internal detail' })).not.toMatch(/internal/);
});
