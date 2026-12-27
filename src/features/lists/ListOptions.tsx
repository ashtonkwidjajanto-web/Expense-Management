import type { ListItem } from '@/types';

/** Entries in use, plus the current one if it has since been turned off. */
export function ListOptions({ items, current = '' }: { items: ListItem[]; current?: string }) {
  const shown = items.filter((i) => i.active || i.code === current);
  return (
    <>
      {/* Keeps the saved value selected if the list hasn't loaded */}
      {current && !shown.some((i) => i.code === current) && <option value={current}>{current}</option>}
      {shown.map((i) => (
        <option key={i.code} value={i.code}>
          {i.name}
          {!i.active && ' (no longer used)'}
        </option>
      ))}
    </>
  );
}
