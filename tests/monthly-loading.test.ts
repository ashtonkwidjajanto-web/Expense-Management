// loadMonth must never return a month that is incomplete or changed while loading.
import { beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>>, answers: [] as unknown[][], months: [] as string[] }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: async (_name: string, args: { p_from: string }) => {
      db.months.push(args.p_from);
      if (args.p_from === '2026-11-01') return { data: [], error: null };
      return { data: db.answers.length > 1 ? db.answers.shift() : db.answers[0], error: null };
    },
    from: (table: string) => {
      let after = '';
      let undated = false;
      const q = {
        select: () => q, gte: () => q, lte: () => q, lt: () => q, order: () => q, limit: () => q,
        is: () => ((undated = true), q),
        gt: (_c: string, id: string) => ((after = id), q),
        then: (resolve: (r: unknown) => void) =>
          resolve({ data: table === 'expenses' && !undated ? db.rows.filter((r) => String(r.id) > after).slice(0, 1000) : [], error: null }),
      };
      return q;
    },
  },
}));
import { loadMonth } from '@/data/monthly';

const totals = (fingerprint: string, count = 2500) => [{ approved: false, currency: 'CAD', category: 'Materials', factory: 'F1', expense_count: count, total: 250, fingerprint }];
beforeEach(() => {
  db.rows = Array.from({ length: 2500 }, (_, i) => ({ id: String(i).padStart(5, '0'), currency: 'CAD', category: 'Materials', factory: 'F1', total: 0.1, report: null }));
  db.months = [];
});

it('returns every expense once the totals match, plus the month before', async () => {
  db.answers = [totals('a')];
  const data = await loadMonth('2026-12');
  expect(data.expenses).toHaveLength(2500);
  expect(db.months).toContain('2026-11-01');
});
it('tries again if something changed, and accepts a settled month', async () => {
  db.answers = [totals('a'), totals('b'), totals('b')];
  expect((await loadMonth('2026-12')).expenses).toHaveLength(2500);
});
it('refuses a month that keeps changing', async () => {
  db.answers = [totals('a'), totals('b'), totals('c'), totals('d')];
  await expect(loadMonth('2026-12')).rejects.toThrow(/were being changed/);
});
it('refuses an incomplete month', async () => {
  db.answers = [totals('a', 2501)];
  await expect(loadMonth('2026-12')).rejects.toThrow(/couldn’t be loaded completely/);
});
