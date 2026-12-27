// Contents of the monthly Excel workbook. Totals count approved expenses only, by
// transaction date, and are added up here in whole cents. They are written as plain
// numbers, already checked against the database (see data/monthly.ts).
import type { Expense, PersonRef, Report } from '@/types';
import type { ListNames } from './csv';
import { personName } from './format';
import { fromCents, toCents } from './money';
import { monthName, shiftMonth } from './month';
import { expenseProblems } from './problems';
import type { Cell, CellStyle, Sheet } from './xlsx';

export interface MonthlyExpense extends Expense {
  owner: PersonRef | null;
  report: (Pick<Report, 'id' | 'name' | 'status' | 'employee_name' | 'period_start' | 'period_end' | 'decided_at'> & { reviewer: PersonRef | null }) | null;
}

/** One group of the database's monthly_totals. */
export interface MonthlyTotal {
  approved: boolean;
  currency: string | null;
  category: string | null;
  factory: string | null;
  expense_count: number;
  total: number | null;
  fingerprint: string;
}

export interface WaitingReceipt {
  id: string;
  file_name: string;
  created_at: string;
  owner: PersonRef | null;
}

export interface MonthlyData {
  month: string;
  /** Dated in the month. */
  expenses: MonthlyExpense[];
  /** Saved without a date, so they can't be placed in any month. */
  undated: MonthlyExpense[];
  /** Uploaded, but nobody has entered the details. */
  receipts: WaitingReceipt[];
  /** The month before, from the database. */
  previous: MonthlyTotal[];
}

export interface WorkbookContext {
  names: ListNames;
  createdBy: string;
  createdAt: string;
  /** For links back to each expense, e.g. https://example.com */
  siteUrl: string;
}

export const isApproved = (e: MonthlyExpense) => e.report?.status === 'approved';

const t = (value: string | null | undefined, style: CellStyle = 'text'): Cell => ({ value: value ?? null, style });
const money = (cents: number, bold = false): Cell => ({ value: fromCents(cents), style: bold ? 'moneyBold' : 'money' });
const amount = (value: number | string | null): Cell => ({ value: value === null ? null : fromCents(toCents(value) ?? Number.NaN), style: 'money' });

function statusOf(e: MonthlyExpense): string {
  if (!e.reviewed) return 'Not reviewed';
  return e.report ? { draft: 'Draft', submitted: 'Waiting for approval', rejected: 'Rejected', approved: 'Approved' }[e.report.status] : 'Not in a report';
}

/** Same merchant, date, amount and currency: worth a look, never proof. */
export function possibleDuplicates(expenses: ReadonlyArray<MonthlyExpense>): Map<string, number> {
  const groups = new Map<string, string[]>();
  for (const e of expenses) {
    if (!e.merchant || e.total === null) continue;
    const key = [e.merchant.trim().toLowerCase(), e.transaction_date, toCents(e.total), e.currency].join('|');
    groups.set(key, [...(groups.get(key) ?? []), e.id]);
  }
  return new Map([...groups.values()].filter((ids) => ids.length > 1).flatMap((ids) => ids.map((id) => [id, ids.length] as const)));
}

const byDate = (a: MonthlyExpense, b: MonthlyExpense) =>
  (a.transaction_date ?? '').localeCompare(b.transaction_date ?? '') || (a.merchant ?? '').localeCompare(b.merchant ?? '') || a.id.localeCompare(b.id);

function expenseSheet(name: string, expenses: MonthlyExpense[], ctx: WorkbookContext, approved: boolean): Sheet {
  const columns: Array<[string, number, (e: MonthlyExpense) => Cell]> = [
    ['Date', 12, (e) => t(e.transaction_date, 'date')],
    ['Merchant', 28, (e) => t(e.merchant)],
    ['Factory', 18, (e) => t(ctx.names.factoryName(e.factory) || 'Unassigned')],
    ['Category', 20, (e) => t(ctx.names.categoryName(e.category) || 'Unassigned')],
    ['Subtotal', 12, (e) => amount(e.subtotal)],
    ['Tax', 11, (e) => amount(e.tax)],
    ['Tip', 11, (e) => amount(e.tip)],
    ['Discount', 11, (e) => amount(e.discount)],
    ['Total', 13, (e) => amount(e.total)],
    ['Currency', 10, (e) => t(e.currency)],
    ['Business purpose', 30, (e) => t(e.business_purpose)],
    ['Notes', 30, (e) => t(e.notes)],
    ['Difference explanation', 24, (e) => t(e.mismatch_reason)],
    ['Employee', 22, (e) => t(e.report?.employee_name || personName(e.owner))],
    ['Report', 26, (e) => t(e.report?.name)],
    ...(approved
      ? ([
          ['Approved by', 20, (e) => t(personName(e.report!.reviewer))],
          ['Approved on', 17, (e) => t(e.report!.decided_at, 'datetime')],
        ] as Array<[string, number, (e: MonthlyExpense) => Cell]>)
      : ([['Status', 20, (e) => t(statusOf(e))]] as Array<[string, number, (e: MonthlyExpense) => Cell]>)),
    ['Receipt', 10, (e) => t(e.receipt_id ? 'Yes' : 'No')],
    ['Expense ID', 38, (e) => ({ value: e.id, style: 'link', link: `${ctx.siteUrl}/expenses/${e.id}` })],
  ];
  const right = new Set(['Subtotal', 'Tax', 'Tip', 'Discount', 'Total']);
  return {
    name,
    table: true,
    widths: columns.map(([, width]) => width),
    rows: [
      columns.map(([title]) => t(title, right.has(title) ? 'headerRight' : 'header')),
      ...[...expenses].sort(byDate).map((e) => columns.map(([, , cell]) => cell(e))),
    ],
  };
}

function attentionSheet(data: MonthlyData, ctx: WorkbookContext): Sheet {
  const duplicates = possibleDuplicates(data.expenses);
  const rows: Cell[][] = [];
  for (const e of [...data.expenses].sort(byDate).concat(data.undated)) {
    const problems = expenseProblems(e, e.report ?? { period_start: null, period_end: null });
    if (!e.factory) problems.push('No factory');
    const copies = duplicates.get(e.id);
    if (copies) problems.push(`Possible duplicate (${copies} with the same merchant, date and amount)`);
    if (problems.length === 0) continue;
    rows.push([
      t(problems.join('; '), 'wrap'), t(statusOf(e)), t(e.transaction_date, 'date'), t(e.merchant),
      t(ctx.names.factoryName(e.factory) || 'Unassigned'), t(ctx.names.categoryName(e.category) || 'Unassigned'),
      amount(e.total), t(e.currency), t(e.report?.employee_name || personName(e.owner)), t(e.report?.name),
      { value: e.id, style: 'link', link: `${ctx.siteUrl}/expenses/${e.id}` },
    ]);
  }
  for (const r of data.receipts) {
    rows.push([
      t('Receipt uploaded, but its details haven’t been entered', 'wrap'), t('Not an expense yet'), t(null), t(r.file_name), t(null), t(null),
      t(null), t(null), t(personName(r.owner)), t(null), { value: r.id, style: 'link', link: `${ctx.siteUrl}/receipts/${r.id}` },
    ]);
  }
  return {
    name: 'Needs attention',
    table: true,
    widths: [48, 20, 12, 28, 18, 20, 13, 10, 22, 26, 38],
    rows: [
      ['Problem', 'Status', 'Date', 'Merchant or file', 'Factory', 'Category', 'Total', 'Currency', 'Employee', 'Report', 'ID'].map((h) => t(h, h === 'Total' ? 'headerRight' : 'header')),
      ...rows,
    ],
  };
}

const sum = (list: ReadonlyArray<{ total: number | string | null }>) => list.reduce((cents, e) => cents + (toCents(e.total) ?? 0), 0);

function summarySheet(data: MonthlyData, ctx: WorkbookContext, attention: number): Sheet {
  const approved = data.expenses.filter(isApproved);
  const pending = data.expenses.filter((e) => !isApproved(e));
  const before = data.previous.filter((g) => g.approved);
  const currencies = [...new Set([...data.expenses, ...before].map((e) => e.currency).filter((c): c is string => !!c))].sort();
  const factoryName = (code: string | null) => ctx.names.factoryName(code) || 'Unassigned';
  const categoryName = (code: string | null) => ctx.names.categoryName(code) || 'Unassigned';
  const last = monthName(shiftMonth(data.month, -1));

  const rows: Cell[][] = [
    [t('Procurement summary', 'title')],
    [t(monthName(data.month), 'bold')],
    [t(`Totals count approved expenses only, by transaction date. They can still grow if late reports are approved. Currencies are never converted.`, 'muted')],
    [],
    ['Currency', 'Approved expenses', 'Approved total', last, 'Change', 'Not yet approved', 'Not yet approved total'].map((h, i) => t(h, i ? 'headerRight' : 'header')),
  ];
  for (const currency of currencies) {
    const mine = approved.filter((e) => e.currency === currency);
    const waiting = pending.filter((e) => e.currency === currency);
    const previous = sum(before.filter((g) => g.currency === currency));
    rows.push([
      t(currency, 'bold'), { value: mine.length, style: 'int' }, money(sum(mine), true), money(previous), money(sum(mine) - previous),
      { value: waiting.length, style: 'int' }, money(sum(waiting)),
    ]);
  }
  if (currencies.length === 0) rows.push([t('No expenses')]);

  let widest = 7;
  for (const currency of currencies) {
    const mine = approved.filter((e) => e.currency === currency);
    const previous = before.filter((g) => g.currency === currency);
    if (mine.length + previous.length === 0) continue;
    const factories = [...new Set(mine.map((e) => e.factory))].sort((a, b) => Number(a === null) - Number(b === null) || factoryName(a).localeCompare(factoryName(b)));
    const categories = [...new Set([...mine, ...previous].map((e) => e.category))].sort((a, b) => categoryName(a).localeCompare(categoryName(b)));
    widest = Math.max(widest, factories.length + 4);

    rows.push([], [t(`${currency}: approved spending by category and factory`, 'bold')]);
    rows.push([t('Category', 'header'), ...factories.map((f) => t(factoryName(f), 'headerRight')), t('Total', 'headerRight'), t(last, 'headerRight'), t('Change', 'headerRight')]);
    const line = (title: string, now: MonthlyExpense[], then: MonthlyTotal[], bold: boolean): Cell[] => [
      t(title, bold ? 'bold' : 'text'),
      ...factories.map((f) => money(sum(now.filter((e) => e.factory === f)), bold)),
      money(sum(now), true),
      money(sum(then), bold),
      money(sum(now) - sum(then), bold),
    ];
    for (const c of categories) rows.push(line(categoryName(c), mine.filter((e) => e.category === c), previous.filter((g) => g.category === c), false));
    rows.push(line('Total', mine, previous, true));
  }

  rows.push(
    [],
    [t('Checks', 'bold')],
    [t(`All ${data.expenses.length.toLocaleString('en')} expenses dated in ${monthName(data.month)} are included. Counts and totals match the database.`)],
    [t(attention === 0 ? 'Nothing needs attention.' : `${attention.toLocaleString('en')} item${attention === 1 ? '' : 's'} on the “Needs attention” sheet.`, attention === 0 ? 'text' : 'warn')],
    [],
    [t('Created by', 'muted'), t(ctx.createdBy, 'muted')],
    [t('Created on', 'muted'), t(ctx.createdAt, 'datetime')],
  );
  return { name: 'Summary', widths: [30, ...Array<number>(widest - 1).fill(19)], rows };
}

export function buildWorkbook(data: MonthlyData, ctx: WorkbookContext): { sheets: Sheet[]; counts: { approved: number; pending: number; attention: number } } {
  const approved = data.expenses.filter(isApproved);
  const pending = data.expenses.filter((e) => !isApproved(e));
  const attention = attentionSheet(data, ctx);
  const items = attention.rows.length - 1;
  return {
    sheets: [
      summarySheet(data, ctx, items),
      expenseSheet('Approved expenses', approved, ctx, true),
      expenseSheet('Not yet approved', pending, ctx, false),
      attention,
    ],
    counts: { approved: approved.length, pending: pending.length, attention: items },
  };
}
