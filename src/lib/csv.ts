// CSV export with protection against spreadsheet formula injection.
import type { Expense, Report } from '@/types';
import { formatAmountPlain } from './money';

const FORMULA_TRIGGERS = /^(\s*[=+\-@]|[\t\r])/;

/**
 * Escape a value for CSV. Text that a spreadsheet could interpret as a formula
 * (starting with = + - @, even after spaces, or a tab/carriage return) is prefixed with a single
 * quote. Numbers are emitted as-is.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  let text = String(value);
  if (FORMULA_TRIGGERS.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text) || text !== text.trim()) {
    text = `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function toCsv(rows: Array<Array<string | number | null | undefined>>): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

export const REPORT_CSV_HEADERS = [
  'Report name', 'Employee name', 'Transaction date', 'Merchant', 'Category',
  'Business purpose or notes', 'Subtotal', 'Tax', 'Tip', 'Discount', 'Total amount', 'Currency',
];

export function buildReportCsv(
  report: Pick<Report, 'name'>,
  employeeName: string,
  expenses: ReadonlyArray<Expense>,
): string {
  const rows = expenses.map((e) => [
    report.name,
    employeeName,
    e.transaction_date ?? '',
    e.merchant ?? '',
    e.category ?? '',
    [e.business_purpose, e.notes].filter((v) => v && v.trim()).join(' — '),
    formatAmountPlain(e.subtotal),
    formatAmountPlain(e.tax),
    formatAmountPlain(e.tip),
    formatAmountPlain(e.discount),
    formatAmountPlain(e.total),
    e.currency ?? '',
  ]);
  // Amounts are formatted strings like "12.50" — never formula triggers.
  return toCsv([REPORT_CSV_HEADERS, ...rows]);
}

export function downloadTextFile(filename: string, content: string, mime = 'text/csv;charset=utf-8') {
  // BOM so spreadsheet apps detect UTF-8
  const blob = new Blob(['\uFEFF', content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safeFileName(name: string): string {
  return name.replace(/[^a-z0-9-_ ]/gi, '').trim().replace(/\s+/g, '-').toLowerCase() || 'report';
}
