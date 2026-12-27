import { createContext, useContext } from 'react';
import type { ListItem } from '@/types';

export interface Lists {
  categories: ListItem[];
  factories: ListItem[];
  /** False until both lists have loaded; names shown before that are the stored codes. */
  ready: boolean;
  error: string | null;
  reload: () => Promise<void>;
  categoryName: (code: string | null) => string;
  factoryName: (code: string | null) => string;
}

export const ListsContext = createContext<Lists | null>(null);

const nameIn = (items: ListItem[]) => (code: string | null) => (code ? (items.find((i) => i.code === code)?.name ?? code) : '');

export function toLists(categories: ListItem[], factories: ListItem[]): Pick<Lists, 'categories' | 'factories' | 'categoryName' | 'factoryName'> {
  return { categories, factories, categoryName: nameIn(categories), factoryName: nameIn(factories) };
}

export function useLists(): Lists {
  const lists = useContext(ListsContext);
  if (!lists) throw new Error('useLists must be used inside ListsProvider');
  return lists;
}
