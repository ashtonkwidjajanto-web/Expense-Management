// listReportExpenses from start to finish, against a stand-in for Supabase that
// caps every response at 1,000 rows like the real one.
import { beforeEach, expect, it, vi } from 'vitest';

type Row = { id: string; report_id: string; currency: string; total: number; transaction_date: string; created_at: string };
const db = vi.hoisted(() => ({ rows: [] as Row[], totals: [] as unknown[][], requests: 0 }));

vi.mock('@/lib/supabase', () => {
  const query = (table: string) => {
    let after = '';
    const q = {
      select: () => q, eq: () => q, order: () => q, limit: () => q,
      gt: (_column: string, id: string) => ((after = id), q),
      then: (resolve: (r: { data: unknown; error: null }) => void) => {
        db.requests += 1;
        // Each totals request takes the next answer; the last one repeats.
        if (table === 'report_totals') return resolve({ data: db.totals.length > 1 ? db.totals.shift() : db.totals[0], error: null });
        resolve({ data: db.rows.filter((r) => r.id > after).slice(0, 1000), error: null });
      },
    };
    return q;
  };
  return { supabase: { from: query } };
});

import { listReportExpenses } from '@/data/expenses';

const right = [{ currency: 'CAD', total: 300, expense_count: 3000 }, { currency: 'USD', total: 300, expense_count: 3000 }];
const wrong = [{ currency: 'CAD', total: 300, expense_count: 2999 }, { currency: 'USD', total: 300, expense_count: 3001 }];

beforeEach(() => {
  db.rows = Array.from({ length: 6000 }, (_, i) => ({
    id: String(i).padStart(6, '0'), report_id: 'r', currency: i % 2 ? 'USD' : 'CAD', total: 0.1,
    transaction_date: '2026-12-01', created_at: '2026-12-01T00:00:00Z',
  }));
  db.requests = 0;
});

it('loads 6,000 expenses across pages', async () => {
  db.totals = [right];
  const rows = await listReportExpenses('r');
  expect(new Set(rows.map((r) => r.id)).size).toBe(6000);
});
it('retries once when the first check fails', async () => {
  db.totals = [wrong, right];
  expect(await listReportExpenses('r')).toHaveLength(6000);
});
it('refuses to return anything when the check keeps failing', async () => {
  db.totals = [wrong];
  await expect(listReportExpenses('r')).rejects.toThrow(/couldn’t be loaded completely/);
  expect(db.requests).toBe(16); // two attempts, each 6 pages + the empty page + totals
});
