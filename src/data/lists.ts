import { supabase } from '@/lib/supabase';
import type { ListItem, ListName } from '@/types';

export async function loadList(list: ListName): Promise<ListItem[]> {
  const { data, error } = await supabase.from(list).select('*').order('sort').order('name');
  if (error) throw error;
  return data as ListItem[];
}

/** Admin only. The code is permanent; later renames don't change it. */
export async function addListItem(list: ListName, values: Pick<ListItem, 'code' | 'name' | 'description'>): Promise<void> {
  const { error } = await supabase.from(list).insert(values);
  if (error) throw error;
}

/** Admin only. */
export async function updateListItem(
  list: ListName,
  code: string,
  patch: Partial<Pick<ListItem, 'name' | 'description' | 'active'>>,
): Promise<void> {
  const { data, error } = await supabase.from(list).update(patch).eq('code', code).select('code');
  if (error) throw error;
  if (!data.length) throw new Error('This entry could not be changed.');
}
