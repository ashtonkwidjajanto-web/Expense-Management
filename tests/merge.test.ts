import { expect, it } from 'vitest';
import { changedFields } from '@/lib/merge';

it('finds only the fields that changed', () => {
  const opened = { total: 99, notes: null, merchant: 'A' };
  expect(changedFields(opened, { total: 12.2, notes: '', merchant: 'A' })).toEqual({ total: 12.2 });
  expect(changedFields(opened, { ...opened, notes: 'late' })).toEqual({ notes: 'late' });
});
