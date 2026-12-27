import { useEffect, useState, type FormEvent } from 'react';
import { fieldErrors, reportSchema, type ReportFormValues } from '@/lib/validation';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, Input, Textarea } from '@/components/ui/Field';

interface ReportFormDialogProps {
  open: boolean;
  title: string;
  submitLabel: string;
  initial?: Partial<ReportFormValues>;
  onClose: () => void;
  onSave: (values: ReportFormValues) => Promise<void>;
}

export function ReportFormDialog({ open, title, submitLabel, initial, onClose, onSave }: ReportFormDialogProps) {
  const [form, setForm] = useState({ name: '', description: '', period_start: '', period_end: '' });
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({
        name: initial?.name ?? '',
        description: initial?.description ?? '',
        period_start: initial?.period_start ?? '',
        period_end: initial?.period_end ?? '',
      });
      setAttempted(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const parsed = reportSchema.safeParse({ ...form, description: form.description.trim() || null });
  // After a failed save, errors update as fields are corrected.
  const errors: Record<string, string> = attempted && !parsed.success ? fieldErrors(parsed.error) : {};

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setAttempted(!parsed.success);
    if (!parsed.success) return;
    setSaving(true);
    try {
      await onSave(parsed.data);
    } finally {
      setSaving(false);
    }
  }

  const set = (key: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [key]: v }));

  return (
    <Dialog
      open={open}
      title={title}
      onClose={saving ? () => undefined : onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="report-form" variant="primary" loading={saving}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id="report-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Report name" error={errors.name}>
          {(id, d) => <Input id={id} aria-describedby={d} value={form.name} maxLength={120} invalid={errors.name} onChange={(e) => set('name')(e.target.value)} placeholder="e.g. Client visit — Toronto" />}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Period start" error={errors.period_start}>
            {(id, d) => <Input id={id} aria-describedby={d} type="date" value={form.period_start} invalid={errors.period_start} onChange={(e) => set('period_start')(e.target.value)} />}
          </Field>
          <Field label="Period end" error={errors.period_end}>
            {(id, d) => <Input id={id} aria-describedby={d} type="date" value={form.period_end} invalid={errors.period_end} onChange={(e) => set('period_end')(e.target.value)} />}
          </Field>
        </div>
        <Field label="Description (optional)" error={errors.description}>
          {(id, d) => <Textarea id={id} aria-describedby={d} rows={3} maxLength={2000} value={form.description} onChange={(e) => set('description')(e.target.value)} />}
        </Field>
      </form>
    </Dialog>
  );
}

/** Suggest a reporting period covering the given dates (or the current month). */
export function suggestPeriod(dates: Array<string | null>): { period_start: string; period_end: string } {
  const valid = dates.filter((d): d is string => !!d).sort();
  if (valid.length) return { period_start: valid[0], period_end: valid[valid.length - 1] };
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const last = new Date(y, m, 0).getDate();
  return { period_start: `${y}-${pad(m)}-01`, period_end: `${y}-${pad(m)}-${pad(last)}` };
}
