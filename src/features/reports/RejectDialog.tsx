import { useEffect, useState } from 'react';
import { rejectionSchema } from '@/lib/validation';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, Textarea } from '@/components/ui/Field';

export function RejectDialog({
  open, onClose, onReject,
}: { open: boolean; onClose: () => void; onReject: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setReason('');
      setError(undefined);
    }
  }, [open]);

  async function submit() {
    const parsed = rejectionSchema.safeParse({ reason });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setSaving(true);
    try {
      await onReject(parsed.data.reason);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      title="Reject report"
      onClose={saving ? () => undefined : onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="danger" onClick={submit} loading={saving}>
            Reject report
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-ink-soft">The employee will see this feedback and can correct the report and resubmit it.</p>
      <Field label="What needs to change?" error={error}>
        {(id, d) => (
          <Textarea id={id} aria-describedby={d} rows={4} maxLength={2000} value={reason} invalid={error} onChange={(e) => setReason(e.target.value)} />
        )}
      </Field>
    </Dialog>
  );
}
