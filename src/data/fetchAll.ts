// Supabase returns at most a fixed number of rows per request (1,000 by default)
// without saying the list was cut short. This reads every page.

interface Page {
  data: unknown[] | null;
  error: unknown;
}

const PAGE_SIZE = 1000;

/**
 * Read all rows of a query. `page(after, size)` must order by id and return
 * rows whose id is greater than `after`. Paging by id means rows added or
 * removed while loading can't cause duplicates or shift later pages. Stops only
 * at an empty page, so it is correct whatever row limit the server uses.
 */
export async function fetchAll<T extends { id: string }>(
  page: (after: string | null, size: number) => PromiseLike<Page>,
): Promise<T[]> {
  const rows: T[] = [];
  let after: string | null = null;
  for (;;) {
    const { data, error } = await page(after, PAGE_SIZE);
    if (error) throw error;
    const batch = (data ?? []) as T[];
    if (batch.length === 0) return rows;
    rows.push(...batch);
    after = batch[batch.length - 1].id;
  }
}

export function chunk<T>(list: ReadonlyArray<T>, size: number): T[][] {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
}
