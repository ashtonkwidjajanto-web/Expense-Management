// Stage 4: contents of the monthly workbook, and the Excel file itself.
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
import { matchesDatabase } from '@/data/monthly';
import { monthRange, recentMonths, shiftMonth } from '@/lib/month';
import { buildWorkbook, possibleDuplicates, type MonthlyData, type MonthlyExpense, type MonthlyTotal } from '@/lib/workbook';
import { columnName, excelDate, toXlsx, type Sheet } from '@/lib/xlsx';

const names = {
  categoryName: (c: string | null) => c ?? '',
  factoryName: (c: string | null) => (c === 'F1' ? 'Surrey Plant' : (c ?? '')),
};
let n = 0;
const make = (patch: Partial<MonthlyExpense> = {}, status: 'approved' | 'draft' | 'submitted' | null = 'approved'): MonthlyExpense => ({
  id: `e${++n}`, version: 1, user_id: 'u', receipt_id: null, report_id: status && 'r', merchant: `Shop ${n}`, transaction_date: '2026-12-05', currency: 'CAD',
  subtotal: null, tax: null, tip: null, discount: null, total: 10, category: 'Materials', factory: 'F1', business_purpose: null, notes: null,
  mismatch_reason: null, reviewed: true, created_at: '', updated_at: '', owner: { full_name: 'Sam', email: 's@x' },
  report: status && { id: 'r', name: 'Dec', status, employee_name: null, period_start: '2026-12-01', period_end: '2026-12-31', decided_at: '2026-12-20T10:00:00Z', reviewer: { full_name: 'Alex', email: 'a@x' } },
  ...patch,
});
const month = (expenses: MonthlyExpense[], patch: Partial<MonthlyData> = {}): MonthlyData => ({ month: '2026-12', expenses, undated: [], receipts: [], previous: [], ...patch });
const group = (patch: Partial<MonthlyTotal> = {}): MonthlyTotal => ({ approved: true, currency: 'CAD', category: 'Materials', factory: 'F1', expense_count: 1, total: 10, fingerprint: 'x', ...patch });
const build = (data: MonthlyData) => buildWorkbook(data, { names, createdBy: 'Alex', createdAt: '2026-12-27T10:00:00Z', siteUrl: 'https://app.test' });
const values = (sheet: Sheet) => sheet.rows.map((r) => r.map((c) => c.value));
const sheetOf = (data: MonthlyData, name: string) => values(build(data).sheets.find((s) => s.name === name)!);

describe('summary', () => {
  const data = month(
    [
      make({ total: 0.1 }), make({ total: 0.2 }), make({ total: 100, factory: 'F2', category: 'Services' }), make({ total: 7, currency: 'USD', factory: null }),
      make({ total: 5000 }, 'submitted'), make({ total: 60 }, null),
    ],
    { previous: [group({ total: 40 }), group({ approved: false, total: 999 }), group({ category: 'Freight', total: 5 })] },
  );
  const rows = sheetOf(data, 'Summary');
  it('counts approved spending only and keeps the rest apart', () => {
    expect(rows.find((r) => r[0] === 'CAD')).toEqual(['CAD', 3, 100.3, 45, 55.3, 2, 5060]);
    expect(rows.find((r) => r[0] === 'USD')).toEqual(['USD', 1, 7, 0, 7, 0, 0]);
  });
  it('splits each currency by category and factory, with last month alongside', () => {
    const start = rows.findIndex((r) => r[0] === 'CAD: approved spending by category and factory');
    expect(rows.slice(start + 1, start + 6)).toEqual([
      ['Category', 'F2', 'Surrey Plant', 'Total', 'November 2026', 'Change'],
      ['Freight', 0, 0, 0, 5, -5],
      ['Materials', 0, 0.3, 0.3, 40, -39.7],
      ['Services', 100, 0, 100, 0, 100],
      ['Total', 100, 0.3, 100.3, 45, 55.3],
    ]);
    expect(rows.some((r) => r[0] === 'Category' && r[1] === 'Unassigned')).toBe(true); // the USD expense
  });
});

describe('expense sheets', () => {
  it('puts every expense on exactly one sheet, linked back to the app', () => {
    const data = month([make(), make({}, 'submitted'), make({}, 'draft'), make({}, null), make({ reviewed: false }, null)]);
    const ids = ['Approved expenses', 'Not yet approved'].flatMap((s) => sheetOf(data, s).slice(1).map((r) => r[r.length - 1]));
    expect([...ids].sort()).toEqual(data.expenses.map((e) => e.id).sort());
    const approved = build(data).sheets[1];
    expect(approved.rows[1].slice(-1)[0].link).toBe(`https://app.test/expenses/${data.expenses[0].id}`);
    const status = sheetOf(data, 'Not yet approved')[0].indexOf('Status');
    expect(sheetOf(data, 'Not yet approved').slice(1).map((r) => r[status]).sort()).toEqual(['Draft', 'Not in a report', 'Not reviewed', 'Waiting for approval']);
  });
  it('shows a renamed factory by its current name', () => {
    expect(sheetOf(month([make()]), 'Approved expenses')[1][2]).toBe('Surrey Plant');
  });
});

describe('needs attention', () => {
  const problems = (data: MonthlyData) => sheetOf(data, 'Needs attention').slice(1).map((r) => r[0]);
  it('is empty when all is well', () => expect(problems(month([make()]))).toEqual([]));
  it('lists each kind of problem', () => {
    expect(problems(month([make({ factory: null })]))).toEqual(['No factory']);
    expect(problems(month([make({ subtotal: 10, total: 99 })]))).toEqual(['Amounts don’t add up']);
    expect(problems(month([make({ subtotal: 10, total: 99, mismatch_reason: 'Deposit' })]))).toEqual([]);
    expect(problems(month([], { undated: [make({ transaction_date: null, reviewed: false }, null)] }))).toEqual(['Not reviewed; No date']);
    expect(problems(month([], { receipts: [{ id: 'r9', file_name: 'a.png', created_at: '', owner: null }] }))).toEqual(['Receipt uploaded, but its details haven’t been entered']);
  });
  it('flags possible duplicates, ignoring case and spaces but not different amounts', () => {
    const a = make({ merchant: 'Steel Co' }), b = make({ merchant: ' steel co ' }), c = make({ merchant: 'Steel Co', total: 11 });
    expect([...possibleDuplicates([a, b, c]).keys()]).toEqual([a.id, b.id]);
  });
});

describe('matching the database', () => {
  const list = [make({ total: 0.1 }), make({ total: 0.2 }), make({ total: null, currency: null }, null)];
  const right = [group({ expense_count: 2, total: 0.3 }), group({ approved: false, currency: null, total: null })];
  it('accepts a full match only', () => {
    expect(matchesDatabase(list, right)).toBe(true);
    expect(matchesDatabase(list.slice(1), right)).toBe(false);
    expect(matchesDatabase([...list, list[0]], right)).toBe(false);
    expect(matchesDatabase(list, [{ ...right[0], total: 0.31 }, right[1]])).toBe(false);
    expect(matchesDatabase(list, [{ ...right[0], factory: 'F2' }, right[1]])).toBe(false);
    expect(matchesDatabase(list, [right[0]])).toBe(false);
  });
  it('rejects malformed amounts', () => expect(matchesDatabase([make({ total: 'x' as never })], [group({ total: 0 })])).toBe(false));
});

describe('months', () => {
  it('handles year ends and leap years', () => {
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(recentMonths(3, new Date(2027, 0, 31))).toEqual(['2027-01', '2026-12', '2026-11']);
  });
});

describe('the Excel file', () => {
  const xml = (sheet: Partial<Sheet>) => strFromU8(unzipSync(toXlsx([{ name: 'S', widths: [10], rows: [], ...sheet }]))['xl/worksheets/sheet1.xml']);
  it('writes text as text, so formulas typed into an expense never run', () => {
    const out = xml({ rows: [[{ value: '=HYPERLINK("http://bad","x")' }]] });
    expect(out).toContain('t="inlineStr"');
    expect(out).not.toContain('<f>');
  });
  it('escapes markup and drops characters Excel would reject', () => {
    expect(xml({ rows: [[{ value: '<b>&"A"\u0000\u0008\uD800 工廠 😀' }]] })).toContain('&lt;b&gt;&amp;&quot;A&quot; 工廠 😀</t>');
  });
  it('stores dates and amounts as numbers', () => {
    expect(excelDate('2026-12-31')).toBe(46387);
    expect(xml({ rows: [[{ value: '2026-12-31', style: 'date' }, { value: 12.2, style: 'money' }]] })).toMatch(/<v>46387<\/v>.*<v>12.2<\/v>/);
    expect(() => xml({ rows: [[{ value: Number.NaN }]] })).toThrow(/not a valid number/);
  });
  it('names columns past Z', () => expect([0, 25, 26, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'ZZ', 'AAA']));
});
