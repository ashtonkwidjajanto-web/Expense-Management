// E1: a report with problems must never produce a normal-looking export.
import { describe, expect, it } from 'vitest';
import sampleCsv from './fixtures/qa-m6-redacted.csv?raw';
import { prepareExport, type ExportKind } from '@/lib/export';
import type { Expense, ReportStatus, ReportWithRefs } from '@/types';

const names = { categoryName: (c: string | null) => c ?? '', factoryName: (c: string | null) => (c === 'F1' ? 'Surrey Plant' : (c ?? '')) };
const run = (kind: ExportKind, r: ReportWithRefs, expenses: Expense[]) => prepareExport(kind, r, expenses, names);

/** Minimal CSV reader, so tests check what a spreadsheet would see. */
function parse(csv: string): string[][] {
  const rows: string[][] = [[]];
  for (const m of csv.matchAll(/("(?:[^"]|"")*"|[^,\r\n]*)(,|\r\n|$)/g)) {
    const quoted = m[1].startsWith('"');
    rows[rows.length - 1].push(quoted ? m[1].slice(1, -1).replace(/""/g, '"') : m[1]);
    if (m[2] === '\r\n') rows.push([]);
    if (m[2] === '') break;
  }
  return rows;
}

const HEADERS = [
  'Report name', 'Employee name', 'Transaction date', 'Merchant', 'Category', 'Business purpose or notes',
  'Subtotal', 'Tax', 'Tip', 'Discount', 'Total amount', 'Currency',
  'Expense ID', 'Report status', 'Period start', 'Period end', 'Difference explanation', 'Factory',
];

// The two rows from the QA download. The file has no period, status or IDs, so those are supplied here.
const sample = parse(sampleCsv.replace(/^\uFEFF/, '').trimEnd());
const num = (s: string) => (s === '' ? null : Number(s));
const [november, december] = sample.slice(1).map((c, i): Expense => ({
  id: `synthetic-${i + 1}`, version: 1, user_id: 'u', receipt_id: null, report_id: 'r', reviewed: true,
  transaction_date: c[2], merchant: c[3], category: c[4], factory: 'F1', business_purpose: null, notes: c[5],
  subtotal: num(c[6]), tax: num(c[7]), tip: num(c[8]), discount: num(c[9]), total: num(c[10]), currency: c[11],
  mismatch_reason: null, created_at: '', updated_at: '',
}));
const report = (patch: Partial<ReportWithRefs> = {}): ReportWithRefs => ({
  id: 'r', version: 1, user_id: 'u', name: 'QA TEMP M6 audit', employee_name: 'QA Member', description: null,
  period_start: '2026-12-01', period_end: '2026-12-31', status: 'draft', submitted_at: null, decided_at: null,
  decided_by: null, feedback: null, created_at: '', updated_at: '', owner: null, reviewer: null, ...patch,
});
const on = (transaction_date: string): Expense => ({ ...december, transaction_date });

describe('normal export', () => {
  it('refuses the December draft that contains a November expense', () => {
    expect(() => run('normal', report(), [november, december])).toThrow(/dated outside the reporting period/);
  });
  it('exports one CAD 12.20 row once November is removed, with the note intact', () => {
    const { filename, content } = run('normal', report(), [december]);
    const rows = parse(content);
    expect(filename).toBe('qa-temp-m6-audit.csv');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(HEADERS);
    expect(rows[1]).toEqual([
      'QA TEMP M6 audit', 'QA Member', '2026-12-26', 'QA TEMP M6 A', 'Other', 'QA only — QA second tab, 工廠 "A"',
      '10.00', '1.20', '2.00', '1.00', '12.20', 'CAD', 'synthetic-2', 'draft', '2026-12-01', '2026-12-31', '', 'Surrey Plant',
    ]);
  });
  it('keeps the original 12 columns exactly as they were', () => {
    const rows = parse(run('normal', report({ period_start: '2026-11-30' }), [november, december]).content);
    expect(rows.map((r) => r.slice(0, 12))).toEqual(sample);
    expect(rows.slice(1).map((r) => [r[10], r[11]])).toEqual([['4.55', 'USD'], ['12.20', 'CAD']]);
  });
  it.each([['2026-11-30', false], ['2026-12-01', true], ['2026-12-31', true], ['2027-01-01', false]])('%s allowed in December: %s', (date, ok) => {
    const attempt = () => run('normal', report(), [on(date)]);
    if (ok) expect(attempt).not.toThrow();
    else expect(attempt).toThrow();
  });
  it('refuses empty reports, unreviewed or undated expenses and unexplained differences', () => {
    expect(() => run('normal', report(), [])).toThrow(/no expenses/);
    expect(() => run('normal', report(), [{ ...december, reviewed: false }])).toThrow(/review/);
    expect(() => run('normal', report(), [{ ...december, transaction_date: null }])).toThrow(/no date/);
    expect(() => run('normal', report(), [{ ...december, total: 99 }])).toThrow(/don’t add up/);
  });
  it('includes the explanation for an explained difference, and accepts blank optional parts', () => {
    const explained = { ...december, subtotal: 10, tax: null, tip: null, discount: null, total: 14, mismatch_reason: 'Delivery fee' };
    expect(parse(run('normal', report(), [explained]).content)[1][16]).toBe('Delivery fee');
    expect(() => run('normal', report(), [{ ...november, transaction_date: '2026-12-02' }])).not.toThrow();
  });
  it.each<ReportStatus>(['draft', 'rejected', 'submitted', 'approved'])('applies to %s reports and records the status', (status) => {
    expect(parse(run('normal', report({ status }), [december]).content)[1][13]).toBe(status);
    expect(() => run('normal', report({ status }), [november])).toThrow();
  });
});

it('exports an approved report from before factories existed, marked Unassigned', () => {
  const rows = parse(run('normal', report({ status: 'approved' }), [{ ...december, factory: null }]).content);
  expect(rows[1][17]).toBe('Unassigned');
});

describe('exception export', () => {
  it('lists every expense and marks only the affected ones', () => {
    const { filename, content } = run('exceptions', report(), [november, december]);
    const rows = parse(content);
    expect(filename).toBe('EXCEPTIONS-DO-NOT-IMPORT-qa-temp-m6-audit.csv');
    expect(rows[0]).toEqual(['Problem', ...HEADERS]);
    expect(rows.slice(1).map((r) => [r[0], r[3], r[13]])).toEqual([
      ['Outside period: 2026-11-30', '2026-11-30', 'synthetic-1'],
      ['', '2026-12-26', 'synthetic-2'],
    ]);
  });
  it('gives every reason when a row has several problems, and keeps explanations', () => {
    const bad = { ...november, reviewed: false, subtotal: 1 };
    const explained = { ...december, total: 14, mismatch_reason: 'Delivery fee' };
    const rows = parse(run('exceptions', report(), [bad, explained]).content);
    expect(rows[1][0]).toBe('Not reviewed; Outside period: 2026-11-30; Amounts don’t add up');
    expect(rows[2][17]).toBe('Delivery fee');
  });
  it('is not created when nothing is wrong', () => {
    expect(() => run('exceptions', report(), [december])).toThrow(/no problems/);
  });
});
