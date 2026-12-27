import { useState } from 'react';

/** Show long tables in steps so the page stays responsive. */
export function useVisibleRows<T>(rows: ReadonlyArray<T>, step = 200) {
  const [limit, setLimit] = useState(step);
  return { visible: rows.slice(0, limit), hidden: Math.max(0, rows.length - limit), showMore: () => setLimit((n) => n + step) };
}
