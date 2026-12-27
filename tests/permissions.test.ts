// These helpers only decide what the UI shows. Real enforcement is in the
// database and is covered by supabase/tests/database.
import { describe, expect, it } from 'vitest';
import { canEditExpense, canEditReport, canReviewReport, submissionBlocker } from '@/auth/permissions';

describe('report permissions', () => {
  it('lets owners edit only draft and rejected reports', () => {
    const can = (status: 'draft' | 'submitted' | 'approved' | 'rejected', user = 'me') => canEditReport({ user_id: 'me', status }, user);
    expect([can('draft'), can('rejected'), can('submitted'), can('approved')]).toEqual([true, true, false, false]);
    expect(can('draft', 'someone-else')).toBe(false);
  });
  it('lets only admins review, and only submitted reports', () => {
    expect(canReviewReport({ status: 'submitted' }, { role: 'admin' })).toBe(true);
    expect(canReviewReport({ status: 'draft' }, { role: 'admin' })).toBe(false);
    expect(canReviewReport({ status: 'submitted' }, { role: 'member' })).toBe(false);
  });
  it('locks expenses with their report', () => {
    expect(canEditExpense({ user_id: 'me' }, null, 'me')).toBe(true);
    expect(canEditExpense({ user_id: 'me' }, 'submitted', 'me')).toBe(false);
    expect(canEditExpense({ user_id: 'me' }, null, 'admin')).toBe(false);
  });
  it('explains why a report cannot be submitted', () => {
    const dec = { period_start: '2026-12-01', period_end: '2026-12-31' };
    const on = (transaction_date: string, reviewed = true) => ({
      transaction_date, reviewed, factory: 'F1', subtotal: null, tax: null, tip: null, discount: null, total: 5, mismatch_reason: null,
    });
    expect(submissionBlocker([{ ...on('2026-12-05'), subtotal: 1 }], dec)).toMatch(/don’t add up/);
    expect(submissionBlocker([], dec)).toMatch(/at least one/);
    expect(submissionBlocker([on('2026-12-05', false), on('2026-12-05')], dec)).toMatch(/1 expense still needs/);
    expect(submissionBlocker([on('2026-11-30'), on('2027-01-01')], dec)).toMatch(/2 expenses are dated outside/);
    expect(submissionBlocker([{ ...on('2026-12-05'), factory: null }], dec)).toMatch(/1 expense has no factory/);
    expect(submissionBlocker([on('2026-12-01'), on('2026-12-31')], dec)).toBeNull();
  });
});
