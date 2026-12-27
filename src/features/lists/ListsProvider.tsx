import { useMemo, type ReactNode } from 'react';
import { loadList } from '@/data/lists';
import { useAsync } from '@/lib/useAsync';
import { ListsContext, toLists, type Lists } from './useLists';

/** Loads categories and factories once for every signed-in page. */
export function ListsProvider({ children }: { children: ReactNode }) {
  const { data, error, reload } = useAsync(
    async () => {
      const [categories, factories] = await Promise.all([loadList('categories'), loadList('factories')]);
      return { categories, factories };
    },
    [],
    { refreshOnFocus: true },
  );
  const value = useMemo<Lists>(
    () => ({ ...toLists(data?.categories ?? [], data?.factories ?? []), ready: !!data, error: data ? null : error, reload }),
    [data, error, reload],
  );
  return <ListsContext.Provider value={value}>{children}</ListsContext.Provider>;
}
