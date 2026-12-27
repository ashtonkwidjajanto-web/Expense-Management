import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { findAmountInconsistencies } from '@shared/extraction';
import { COMMON_CURRENCIES } from '@/config/app';
import { amountProblem, amountsMismatch, parseAmountInput } from '@/lib/money';
import { mergeTyping } from '@/lib/merge';
import { useUnsavedChanges } from '@/lib/unsaved';
import { expenseSchema, fieldErrors, type ExpenseFormValues } from '@/lib/validation';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { ErrorState } from '@/components/ui/EmptyState';
import { ListOptions } from '@/features/lists/ListOptions';
import { useLists } from '@/features/lists/useLists';
import type { ExpenseInput, ExtractedData, ListItem } from '@/types';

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
    factory: s(v.factory),
    business_purpose: s(v.business_purpose),
    notes: s(v.notes),
    mismatch_reason: s(v.mismatch_reason),
  };
}

const describe = (items: ListItem[], code: string) => items.find((i) => i.code === code)?.description || undefined;

interface ExpenseFormProps {
  /** Saved values. If they change while the form is open, fields the user edited keep their typing. */
  initial: Partial<ExpenseInput>;
  /** Original AI-extracted values, shown as hints where the user changed them. */
  extracted?: ExtractedData['fields'] | null;
  readOnly?: boolean;
  onSubmit: (values: ExpenseFormValues) => Promise<void>;
  /** Footer actions; the form's submit button must be type="submit". */
  actions: (state: { submitting: boolean }) => ReactNode;
  id?: string;
}

export function ExpenseForm({ initial, extracted, readOnly = false, onSubmit, actions, id }: ExpenseFormProps) {
  const lists = useLists();
  const saved = toFormState(initial);
  const [opened, setOpened] = useState<FormState>(saved);
  const [typed, setTyped] = useState<FormState>(saved);
  /** New saved values for fields the user had also edited. */
  const [overlaps, setOverlaps] = useState<Partial<FormState>>({});
  if (JSON.stringify(saved) !== JSON.stringify(opened)) {
    const merged = mergeTyping(typed, opened, saved);
    setOpened(saved);
    setTyped(merged.form);
    setOverlaps({ ...overlaps, ...merged.overlaps });
  }
  // A locked expense shows what's saved, never leftover typing.
  const form = readOnly ? opened : typed;
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const set = (key: keyof FormState) => (value: string) => setTyped((f) => ({ ...f, [key]: value }));

  useUnsavedChanges(JSON.stringify(form) !== JSON.stringify(opened));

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

  /** Under a field: what the receipt says, or what was saved elsewhere, when it differs from what's typed. */
  function hint(key: keyof ExpenseInput): string | undefined {
    const scanned = extracted && key in extracted ? extracted[key as keyof ExtractedData['fields']] : null;
    const scannedText = typeof scanned === 'number' ? scanned.toFixed(2) : (scanned ?? '');
    const label = key === 'category' ? lists.categoryName : key === 'factory' ? lists.factoryName : String;
    if (scannedText && scannedText !== form[key]) return `Read from receipt: ${label(scannedText)}`;
    const other = overlaps[key];
    if (other !== undefined && other !== form[key]) return `Latest saved: ${other ? label(other) : 'blank'}`;
    return undefined;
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
      factory: form.factory,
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

        <Field label="Date" error={errors.transaction_date} hint={hint('transaction_date')}>
          {(fid, d) => (
            <Input id={fid} aria-describedby={d} type="date" value={form.transaction_date} invalid={errors.transaction_date} onChange={(e) => set('transaction_date')(e.target.value)} />
          )}
        </Field>

        {lists.error && !readOnly && <ErrorState message={`Categories and factories couldn’t be loaded. ${lists.error}`} onRetry={() => void lists.reload()} />}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Factory" error={errors.factory} hint={hint('factory') ?? describe(lists.factories, form.factory)}>
            {(fid, d) => (
              <Select id={fid} aria-describedby={d} value={form.factory} invalid={errors.factory} onChange={(e) => set('factory')(e.target.value)}>
                <option value="">Choose…</option>
                <ListOptions items={lists.factories} current={opened.factory} />
              </Select>
            )}
          </Field>
          <Field label="Category" error={errors.category} hint={hint('category') ?? describe(lists.categories, form.category)}>
            {(fid, d) => (
              <Select id={fid} aria-describedby={d} value={form.category} invalid={errors.category} onChange={(e) => set('category')(e.target.value)}>
                <option value="">Choose…</option>
                <ListOptions items={lists.categories} current={opened.category} />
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

        <Field label="Business purpose" error={errors.business_purpose} hint={hint('business_purpose') ?? 'Why this expense was needed.'}>
          {(fid, d) => (
            <Input id={fid} aria-describedby={d} value={form.business_purpose} maxLength={500} onChange={(e) => set('business_purpose')(e.target.value)} />
          )}
        </Field>
        <Field label="Notes (optional)" error={errors.notes} hint={hint('notes')}>
          {(fid, d) => (
            <Textarea id={fid} aria-describedby={d} rows={2} value={form.notes} maxLength={2000} onChange={(e) => set('notes')(e.target.value)} />
          )}
        </Field>
      </fieldset>
      {actions({ submitting })}
    </form>
  );
}
