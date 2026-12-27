import { describe, expect, it } from 'vitest';
import { chunk, fetchAll } from '@/data/fetchAll';
import { isComplete } from '@/lib/reconcile';

const all = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i).padStart(6, '0'), currency: 'CAD', total: 0.1 }));

/** A server that never returns more than `cap` rows, like Supabase. */
const server = (rows: ReturnType<typeof all>, cap: number) => async (after: string | null, size: number) => ({
  data: rows.filter((r) => !after || r.id > after).slice(0, Math.min(size, cap)),
  error: null,
});

describe('fetchAll', () => {
  it.each([0, 1, 999, 1000, 1001, 6000, 10000])('returns all %i rows exactly once', async (n) => {
    const got = await fetchAll(server(all(n), 1000));
    expect(new Set(got.map((r) => (r as { id: string }).id)).size).toBe(n);
    expect(got).toHaveLength(n);
  });
  it('works when the server limit is lower than expected', async () => {
    expect(await fetchAll(server(all(1234), 100))).toHaveLength(1234);
  });
  it('fails instead of returning part of the list', async () => {
    let calls = 0;
    const flaky = async (after: string | null, size: number) =>
      ++calls === 3 ? { data: null, error: new Error('network') } : server(all(5000), 1000)(after, size);
    await expect(fetchAll(flaky)).rejects.toThrow('network');
  });
});

describe('isComplete', () => {
  const expected = { count: 1001, totals: [{ currency: 'CAD', total: 100.1, count: 1001 }] };
  it('accepts a full match and rejects missing rows, duplicates or wrong totals', () => {
    const rows = all(1001);
    expect(isComplete(rows, expected)).toBe(true);
    expect(isComplete(rows.slice(0, 1000), expected)).toBe(false);
    expect(isComplete([...rows.slice(0, 1000), rows[0]], expected)).toBe(false);
    expect(isComplete(rows.map((r, i) => (i ? r : { ...r, total: 9 })), expected)).toBe(false);
  });
  it('counts expenses that have no amount yet', () => {
    expect(isComplete([{ id: 'a', currency: null, total: null }], { count: 1, totals: [] })).toBe(true);
  });
});

it('chunks long lists', () => expect(chunk([1, 2, 3], 2)).toEqual([[1, 2], [3]]));
