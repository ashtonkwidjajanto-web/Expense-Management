import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { findAmountInconsistencies } from '@shared/extraction';
import { COMMON_CURRENCIES, EXPENSE_CATEGORIES } from '@/config/app';
import { amountProblem, amountsMismatch, parseAmountInput } from '@/lib/money';
import { expenseSchema, fieldErrors, type ExpenseFormValues } from '@/lib/validation';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import type { ExpenseInput, ExtractedData } from '@/types';

type AmountKey = 'subtotal' | 'tax' | 'tip' | 'discount' | 'total';
const AMOUNT_FIELDS: Array<{ key: AmountKey; label: string }> = [
  { key: 'subtotal', label: 'Subtotal' },
  { key: 'tax', label: 'Tax' },
  { key: 'tip', label: 'Tip' },
  { key: 'discount', label: 'Discount' },
];

type FormState = Record<keyof ExpenseInput, string>;

function toFormState(v: Partial<ExpenseInput>): FormState {
  const s = (x: unknown) => (x === null || x === undefined ? '' : String(x));
  const amt = (x: number | null | undefined) => (x === null || x === undefined ? '' : Number(x).toFixed(2));
  return {
    merchant: s(v.merchant),
    transaction_date: s(v.transaction_date),
    currency: s(v.currency),
    subtotal: amt(v.subtotal),
    tax: amt(v.tax),
    tip: amt(v.tip),
    discount: amt(v.discount),
    total: amt(v.total),
    category: s(v.category),
    business_purpose: s(v.business_purpose),
    notes: s(v.notes),
    mismatch_reason: s(v.mismatch_reason),
  };
}

interface ExpenseFormProps {
  initial: Partial<ExpenseInput>;
  /** Original AI-extracted values, shown as hints where the user changed them. */
  extracted?: ExtractedData['fields'] | null;
  readOnly?: boolean;
  /** The initial values already include unsaved edits. */
  startsDirty?: boolean;
  onSubmit: (values: ExpenseFormValues) => Promise<void>;
  /** Footer actions; the form's submit button must be type="submit". */
  actions: (state: { submitting: boolean; dirty: boolean }) => ReactNode;
  id?: string;
}

export function ExpenseForm({ initial, extracted, readOnly = false, startsDirty = false, onSubmit, actions, id }: ExpenseFormProps) {
  const [form, setForm] = useState<FormState>(() => toFormState(initial));
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const set = (key: keyof FormState) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  const [opened] = useState(form);
  const dirty = !readOnly && (startsDirty || JSON.stringify(form) !== JSON.stringify(opened));

  // Warn before a refresh or closed tab loses typing.
  useEffect(() => {
    if (!dirty || submitting) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, submitting]);

  const amounts = useMemo(() => {
    const out = {} as Record<AmountKey, number | null>;
    for (const key of ['subtotal', 'tax', 'tip', 'discount', 'total'] as AmountKey[]) {
      const parsed = parseAmountInput(form[key]);
      out[key] = parsed !== null && Number.isNaN(parsed) ? null : parsed;
    }
    return out;
  }, [form]);

  const consistencyWarnings = useMemo(() => findAmountInconsistencies(amounts), [amounts]);

  const mismatch = amountsMismatch(amounts);

  function hint(key: keyof ExpenseInput): string | undefined {
    if (!extracted || !(key in extracted)) return undefined;
    const original = extracted[key as keyof ExtractedData['fields']];
    if (original === null || original === undefined) return undefined;
    const originalText = typeof original === 'number' ? original.toFixed(2) : String(original);
    return originalText !== form[key] ? `Read from receipt: ${originalText}` : undefined;
  }

  /** Validate what's typed right now. */
  function check() {
    const amountErrors: Record<string, string> = {};
    for (const key of Object.keys(amounts) as AmountKey[]) {
      const problem = amountProblem(form[key]);
      if (problem) amountErrors[key] = problem;
    }
    const result = expenseSchema.safeParse({
      merchant: form.merchant,
      transaction_date: form.transaction_date,
      currency: form.currency,
      ...amounts,
      category: form.category,
      business_purpose: form.business_purpose.trim() || null,
      notes: form.notes.trim() || null,
      // Dropped once the amounts add up again
      mismatch_reason: (mismatch && form.mismatch_reason.trim()) || null,
    });
    const problems = { ...(result.success ? {} : fieldErrors(result.error)), ...amountErrors };
    return { problems, values: result.success && Object.keys(problems).length === 0 ? result.data : null };
  }

  // After a failed save, errors update as fields are corrected.
  const errors = attempted ? check().problems : {};

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (readOnly) return;
    const { values } = check();
    setAttempted(!values);
    if (!values) return;

    setSubmitting(true);
    try {
      await onSubmit(values);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form id={id} onSubmit={handleSubmit} noValidate className="space-y-4">
      <fieldset disabled={readOnly || submitting} className="space-y-4">
        <Field label="Merchant" error={errors.merchant} hint={hint('merchant')}>
          {(fid, d) => (
            <Input id={fid} aria-describedby={d} value={form.merchant} invalid={errors.merchant} onChange={(e) => set('merchant')(e.target.value)} maxLength={200} />
          )}
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Date" error={errors.transaction_date} hint={hint('transaction_date')}>
            {(fid, d) => (
              <Input id={fid} aria-describedby={d} type="date" value={form.transaction_date} invalid={errors.transaction_date} onChange={(e) => set('transaction_date')(e.target.value)} />
            )}
          </Field>
          <Field label="Category" error={errors.category} hint={hint('category')}>
            {(fid, d) => (
              <Select id={fid} aria-describedby={d} value={form.category} invalid={errors.category} onChange={(e) => set('category')(e.target.value)}>
                <option value="">Choose…</option>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {AMOUNT_FIELDS.map(({ key, label }) => (
            <Field key={key} label={label} error={errors[key]} hint={hint(key)}>
              {(fid, d) => (
                <Input id={fid} aria-describedby={d} inputMode="decimal" placeholder="0.00" className="text-right tabular-nums" value={form[key]} invalid={errors[key]} onChange={(e) => set(key)(e.target.value)} />
              )}
            </Field>
          ))}
        </div>

        <div className="grid grid-cols-[1fr_7rem] gap-3">
          <Field label="Total" error={errors.total} hint={hint('total')}>
            {(fid, d) => (
              <Input id={fid} aria-describedby={d} inputMode="decimal" placeholder="0.00" className="text-right text-base font-semibold tabular-nums" value={form.total} invalid={errors.total} onChange={(e) => set('total')(e.target.value)} />
            )}
          </Field>
          <Field label="Currency" error={errors.currency} hint={hint('currency')}>
            {(fid, d) => (
              <>
                <Input id={fid} aria-describedby={d} list={`${fid}-list`} maxLength={3} className="uppercase" value={form.currency} invalid={errors.currency} onChange={(e) => set('currency')(e.target.value.toUpperCase())} />
                <datalist id={`${fid}-list`}>
                  {COMMON_CURRENCIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </>
            )}
          </Field>
        </div>

        {consistencyWarnings.length > 0 && (
          <div className="rounded-md bg-warn-tint px-3 py-2 text-sm text-warn" role="status">
            {consistencyWarnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
          </div>
        )}

        {mismatch && (
          <Field label="Why don’t the amounts add up?" error={errors.mismatch_reason} hint="For example, a deposit or a fee. The approver will see this.">
            {(fid, d) => (
              <Input id={fid} aria-describedby={d} value={form.mismatch_reason} maxLength={500} invalid={errors.mismatch_reason} onChange={(e) => set('mismatch_reason')(e.target.value)} />
            )}
          </Field>
        )}

        <Field label="Business purpose" error={errors.business_purpose} hint="Why this expense was needed.">
          {(fid, d) => (
            <Input id={fid} aria-describedby={d} value={form.business_purpose} maxLength={500} onChange={(e) => set('business_purpose')(e.target.value)} />
          )}
        </Field>
        <Field label="Notes (optional)" error={errors.notes}>
          {(fid, d) => (
            <Textarea id={fid} aria-describedby={d} rows={2} value={form.notes} maxLength={2000} onChange={(e) => set('notes')(e.target.value)} />
          )}
        </Field>
      </fieldset>
      {actions({ submitting, dirty })}
    </form>
  );
}
