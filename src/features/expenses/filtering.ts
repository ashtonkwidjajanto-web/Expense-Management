// Pure helpers for the expense table: search, filter and sort.
import type { ExpenseWithRefs } from '@/types';

export type SortKey = 'transaction_date' | 'merchant' | 'category' | 'total';
export type SortDir = 'asc' | 'desc';
export type Assignment = 'all' | 'unassigned' | 'assigned';

export interface ExpenseFilters {
  search: string;
  category: string; // '' = any
  review: 'needs_review' | 'reviewed' | '';
  assignment: Assignment;
}

export const DEFAULT_FILTERS: ExpenseFilters = { search: '', category: '', review: '', assignment: 'all' };

export function filterExpenses(list: ReadonlyArray<ExpenseWithRefs>, f: ExpenseFilters): ExpenseWithRefs[] {
  const q = f.search.trim().toLowerCase();
  return list.filter((e) => {
    if (f.category && e.category !== f.category) return false;
    if (f.review && e.reviewed !== (f.review === 'reviewed')) return false;
    if (f.assignment === 'unassigned' && e.report_id) return false;
    if (f.assignment === 'assigned' && !e.report_id) return false;
    if (q) {
      const haystack = [e.merchant, e.category, e.business_purpose, e.notes, e.report?.name, e.owner?.full_name, e.currency]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function sortExpenses(list: ReadonlyArray<ExpenseWithRefs>, key: SortKey, dir: SortDir): ExpenseWithRefs[] {
  const factor = dir === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    const av = a[key];
    const bv = b[key];
    // Empty values always sort last
    if (av === null || av === undefined) return bv === null || bv === undefined ? 0 : 1;
    if (bv === null || bv === undefined) return -1;
    if (key === 'total') return (Number(av) - Number(bv)) * factor;
    return String(av).localeCompare(String(bv), undefined, { sensitivity: 'base' }) * factor;
  });
}
