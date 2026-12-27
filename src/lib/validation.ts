// Form validation schemas (client-side). The database re-checks everything.
import { z } from 'zod';
import { amountsMismatch } from '@/lib/money';

const amount = z
  .number({ error: 'Enter a valid amount' })
  .min(0, 'Must be zero or more')
  .max(9_999_999_999.99, 'Amount is too large')
  .nullable();

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date');

/** Schema for saving (and confirming) an expense. */
export const expenseSchema = z.object({
  merchant: z.string().trim().min(1, 'Merchant is required').max(200),
  transaction_date: isoDate,
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code, e.g. CAD'),
  subtotal: amount,
  tax: amount,
  tip: amount,
  discount: amount,
  total: amount.refine((v) => v !== null, 'Total is required'),
  // The database checks these against the lists
  category: z.string().min(1, 'Choose a category'),
  factory: z.string().min(1, 'Choose a factory'),
  business_purpose: z.string().trim().max(500).nullable(),
  notes: z.string().trim().max(2000).nullable(),
  mismatch_reason: z.string().trim().max(500).nullable(),
}).superRefine((v, ctx) => {
  if (amountsMismatch(v) && !v.mismatch_reason) {
    ctx.addIssue({ code: 'custom', path: ['mismatch_reason'], message: 'Correct the amounts or explain the difference' });
  }
});
export type ExpenseFormValues = z.infer<typeof expenseSchema>;

export const reportSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(120),
    description: z.string().trim().max(2000).nullable(),
    period_start: isoDate,
    period_end: isoDate,
  })
  .refine((v) => v.period_end >= v.period_start, {
    message: 'End date must be on or after the start date',
    path: ['period_end'],
  });
export type ReportFormValues = z.infer<typeof reportSchema>;

export const rejectionSchema = z.object({
  reason: z.string().trim().min(1, 'Explain what needs to change').max(2000),
});

export const passwordSchema = z
  .object({
    password: z.string().min(8, 'Use at least 8 characters').max(72),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: 'Passwords do not match', path: ['confirm'] });

/** Flatten zod errors into { field: message }. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_form';
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
