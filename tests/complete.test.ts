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
  const row = (id: string, currency: string | null, total: number | null) => ({ id, currency, total });

  it.each([1, 999, 1000, 1001, 6000, 10000])('accepts a full match of %i rows and rejects a missing one', (n) => {
    const rows = all(n);
    const expected = [{ currency: 'CAD', count: n, total: n / 10 }];
    expect(isComplete(rows, expected)).toBe(true);
    expect(isComplete(rows.slice(1), expected)).toBe(false);
  });
  it('rejects duplicates and wrong totals', () => {
    const expected = [{ currency: 'CAD', count: 2, total: 20 }];
    expect(isComplete([row('a', 'CAD', 10), row('b', 'CAD', 10)], expected)).toBe(true);
    expect(isComplete([row('a', 'CAD', 10), row('a', 'CAD', 10)], expected)).toBe(false);
    expect(isComplete([row('a', 'CAD', 10), row('b', 'CAD', 10.01)], expected)).toBe(false);
  });
  it('rejects the wrong number of expenses per currency even when every total matches (E2)', () => {
    const rows = [row('a', 'CAD', 10), row('b', 'CAD', 10), row('c', 'USD', 20)];
    expect(isComplete(rows, [{ currency: 'USD', count: 2, total: 20 }, { currency: 'CAD', count: 1, total: 20 }])).toBe(false);
    expect(isComplete(rows, [{ currency: 'USD', count: 1, total: 20 }, { currency: 'CAD', count: 2, total: 20 }])).toBe(true);
  });
  it('checks currencies whose total is zero', () => {
    const rows = [row('a', 'CAD', 5), row('b', 'USD', 0)];
    expect(isComplete(rows, [{ currency: 'CAD', count: 1, total: 5 }, { currency: 'USD', count: 1, total: 0 }])).toBe(true);
    expect(isComplete(rows, [{ currency: 'CAD', count: 1, total: 5 }, { currency: 'EUR', count: 1, total: 0 }])).toBe(false);
  });
  it('counts expenses with no amount or no currency', () => {
    const rows = [row('a', 'CAD', 5), row('b', 'CAD', null), row('c', null, null)];
    expect(isComplete(rows, [{ currency: 'CAD', count: 2, total: 5 }, { currency: null, count: 1, total: null }])).toBe(true);
    expect(isComplete(rows, [{ currency: 'CAD', count: 1, total: 5 }, { currency: null, count: 2, total: null }])).toBe(false);
  });
  it('rejects a repeated currency in the expected totals', () => {
    const cad = { currency: 'CAD', count: 1, total: 5 };
    expect(isComplete([row('a', 'CAD', 5), row('b', 'USD', 5)], [cad, cad])).toBe(false);
  });
  it.each(['invalid', 'NaN', Number.NaN])('rejects a malformed amount (%s) but accepts a blank one', (bad) => {
    const with_ = (total: string | number | null) => [{ id: 'a', currency: 'CAD', total }];
    expect(isComplete(with_(bad), [{ currency: 'CAD', count: 1, total: 0 }])).toBe(false);
    expect(isComplete(with_(bad), [{ currency: 'CAD', count: 1, total: bad }])).toBe(false);
    expect(isComplete(with_(null), [{ currency: 'CAD', count: 1, total: null }])).toBe(true);
  });
  it('accepts an empty report', () => expect(isComplete([], [])).toBe(true));
});

it('chunks long lists', () => expect(chunk([1, 2, 3], 2)).toEqual([[1, 2], [3]]));
