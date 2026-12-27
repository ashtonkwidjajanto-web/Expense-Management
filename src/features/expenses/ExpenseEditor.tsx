import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCurrentUser } from '@/auth/AuthProvider';
import { canEditExpense } from '@/auth/permissions';
import { DEFAULT_CURRENCY, EXTRACTION_POLL_INTERVAL_MS, EXTRACTION_POLL_TIMEOUT_MS, RECEIPT_READING } from '@/config/app';
import { createExpense, deleteExpense, getExpense, updateExpense } from '@/data/expenses';
import { deleteReceipt, startExtraction, uploadReceipt, type ReceiptWithExpense } from '@/data/receipts';
import { errorMessage, isConflict } from '@/lib/errors';
import { changedFields, FIELD_LABELS } from '@/lib/merge';
import { clearUnsavedChanges } from '@/lib/unsaved';
import { ACCEPT_ATTRIBUTE, validateReceiptFile } from '@/lib/files';
import { formatDateTime, personName } from '@/lib/format';
import type { ExpenseFormValues } from '@/lib/validation';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { Panel } from '@/components/ui/Page';
import { Spinner } from '@/components/ui/Spinner';
import { ExtractionStatusBadge, ReportStatusBadge, ReviewStatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/Toast';
import { ReceiptPreview } from '@/features/receipts/ReceiptPreview';
import type { ExpenseInput, ExpenseWithRefs } from '@/types';
import { useLists } from '@/features/lists/useLists';
import { ExpenseForm } from './ExpenseForm';

interface ExpenseEditorProps {
  expense: ExpenseWithRefs | null;
  receipt: ReceiptWithExpense | null;
  reload: (opts?: { silent?: boolean }) => Promise<void>;
  /** Where to go after saving or deleting. */
  returnTo: string;
}

type Pending = null | 'delete-expense' | 'delete-receipt' | 'remove-receipt';

export function ExpenseEditor({ expense, receipt, reload, returnTo }: ExpenseEditorProps) {
  const { user } = useCurrentUser();
  const navigate = useNavigate();
  const toast = useToast();
  const [confirm, setConfirm] = useState<Pending>(null);
  const [working, setWorking] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  /** Set when a save was refused because the expense changed elsewhere. */
  const [conflict, setConflict] = useState<null | { theirs: Partial<ExpenseInput>; mine: Partial<ExpenseInput>; deleted: boolean }>(null);
  /** Changing this starts the form again from the saved values. */
  const [formKey, setFormKey] = useState(0);

  const ownerId = expense?.user_id ?? receipt?.user_id ?? user.id;
  const editable = canEditExpense({ user_id: ownerId }, expense?.report?.status ?? null, user.id);
  const isOwner = ownerId === user.id;
  const status = receipt?.extraction_status;
  const waiting = RECEIPT_READING && (status === 'processing' || status === 'pending');

  // Poll while the receipt is being read.
  useEffect(() => {
    if (!receipt || !waiting) return;
    const started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started > EXTRACTION_POLL_TIMEOUT_MS) {
        clearInterval(timer);
        return;
      }
      void reload({ silent: true });
    }, EXTRACTION_POLL_INTERVAL_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt?.id, waiting, reload]);

  const extracted = receipt?.extracted?.fields ?? null;
  const warnings = receipt?.extracted?.warnings ?? [];
  const initial: Partial<ExpenseInput> = expense ?? extracted ?? { currency: DEFAULT_CURRENCY };

  /** Go back without asking, once there's nothing left to lose. */
  function leave() {
    clearUnsavedChanges();
    navigate(returnTo);
  }

  async function save(values: ExpenseFormValues) {
    try {
      if (expense) {
        await updateExpense(expense, { ...values, reviewed: true });
      } else {
        await createExpense({ ...values, receipt_id: receipt?.id ?? null });
      }
      toast.success('Expense saved');
      leave();
    } catch (err) {
      if (expense && isConflict(err)) {
        const current = await getExpense(expense.id).catch(() => undefined);
        if (current !== undefined) {
          setConflict({
            deleted: current === null,
            theirs: current ? changedFields(expense, current) : {},
            mine: changedFields(expense, values),
          });
          window.scrollTo({ top: 0 });
          return;
        }
      }
      if (!expense && receipt && (err as { code?: string }).code === '23505') {
        // Reading the receipt finished first and already created its expense.
        await reload({ silent: true });
        toast.error('This receipt was just read automatically. Check the details, then save again.');
        return;
      }
      toast.error(errorMessage(err, 'The expense could not be saved.'));
    }
  }

  /** Load the latest version. The form keeps the user's edits unless they chose to drop them. */
  async function resolveConflict(keepMine: boolean) {
    await reload({ silent: true });
    setConflict(null);
    if (!keepMine) setFormKey((n) => n + 1);
  }

  async function retryExtraction() {
    if (!receipt || extracting) return;
    setExtracting(true);
    try {
      const result = await startExtraction(receipt.id);
      if (result.status === 'completed') toast.success('Receipt read. Check the details.');
      else toast.error(result.error ?? 'Extraction failed.');
    } catch (err) {
      toast.error(errorMessage(err, 'Extraction failed.'));
    } finally {
      setExtracting(false);
      await reload({ silent: true });
    }
  }

  async function attachOrReplace(file: File) {
    if (!expense) return;
    const invalid = validateReceiptFile(file);
    if (invalid) {
      toast.error(invalid);
      return;
    }
    setWorking(true);
    try {
      const newReceipt = await uploadReceipt(user.id, file);
      try {
        await updateExpense(expense, { receipt_id: newReceipt.id });
      } catch (err) {
        await deleteReceipt(newReceipt).catch(() => undefined); // don't leave a stray receipt
        throw err;
      }
      if (receipt) await deleteReceipt(receipt);
      toast.success(receipt ? 'Receipt replaced' : 'Receipt attached');
      if (RECEIPT_READING) {
        setExtracting(true);
        startExtraction(newReceipt.id)
          .catch(() => undefined)
          .finally(() => {
            setExtracting(false);
            void reload({ silent: true });
          });
      }
      await reload({ silent: true });
    } catch (err) {
      toast.error(errorMessage(err, 'The receipt could not be uploaded.'));
    } finally {
      setWorking(false);
    }
  }

  async function runConfirmed() {
    setWorking(true);
    try {
      if (confirm === 'delete-expense' && expense) {
        await deleteExpense(expense);
        toast.success('Expense deleted');
        leave();
      } else if (confirm === 'delete-receipt' && receipt) {
        await deleteReceipt(receipt);
        toast.success('Receipt deleted');
        leave();
      } else if (confirm === 'remove-receipt' && receipt) {
        await deleteReceipt(receipt);
        toast.success('Receipt removed');
        await reload({ silent: true });
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setWorking(false);
      setConfirm(null);
    }
  }

  const needsReview = expense ? expense.reviewed === false : !!receipt;

  return (
    <div className={`grid gap-6 ${receipt || (expense && editable) ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]' : 'max-w-2xl'}`}>
      {/* Receipt column (stacks above the form on mobile) */}
      {(receipt || (expense && editable)) && (
        <Panel className="p-4">
          {receipt ? (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm">
                  {RECEIPT_READING ? <ExtractionStatusBadge status={receipt.extraction_status} /> : <span className="font-medium text-ink">Receipt</span>}
                  {(extracting || (waiting && status === 'processing')) && <Spinner className="h-4 w-4 text-ink-faint" />}
                </div>
                {editable && (
                  <div className="flex gap-2">
                    {RECEIPT_READING && (status === 'failed' || status === 'pending') && (
                      <Button size="sm" onClick={retryExtraction} loading={extracting}>
                        {status === 'failed' ? 'Try again' : 'Read receipt'}
                      </Button>
                    )}
                    {expense && (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => fileInput.current?.click()} disabled={working}>
                          Replace
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirm('remove-receipt')} disabled={working}>
                          Remove
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {RECEIPT_READING && status === 'failed' && receipt.extraction_error && (
                <div className="mb-3 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger" role="alert">
                  {receipt.extraction_error}
                </div>
              )}
              {waiting && (
                <p className="mb-3 text-sm text-ink-soft">
                  {status === 'processing' ? 'Reading the receipt. This usually takes a few seconds.' : 'This receipt hasn’t been read yet.'}{' '}
                  You can also fill in the details yourself.
                </p>
              )}
              {warnings.length > 0 && (
                <div className="mb-3 rounded-md bg-warn-tint px-3 py-2 text-sm text-warn">
                  <p className="font-medium">{editable && needsReview ? 'Check these before saving' : 'Flagged when the receipt was read'}</p>
                  <ul className="mt-1 list-disc pl-5">
                    {warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <ReceiptPreview receipt={receipt} />
              {receipt.extracted?.extracted_at && (
                <p className="mt-2 text-xs text-ink-faint">Read automatically {formatDateTime(receipt.extracted.extracted_at)}</p>
              )}
            </>
          ) : (
            <div className="flex h-full min-h-48 flex-col items-center justify-center gap-3 text-center">
              <p className="text-sm text-ink-soft">No receipt attached.</p>
              <Button size="sm" onClick={() => fileInput.current?.click()} loading={working}>
                Attach receipt
              </Button>
            </div>
          )}
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void attachOrReplace(file);
            }}
          />
        </Panel>
      )}

      {/* Form column */}
      <Panel className="p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          {expense && <ReviewStatusBadge reviewed={expense.reviewed} />}
          {expense?.report && (
            <span className="flex items-center gap-1.5 text-ink-soft">
              in{' '}
              <Link to={`/reports/${expense.report.id}`} className="link">
                {expense.report.name}
              </Link>
              <ReportStatusBadge status={expense.report.status} />
            </span>
          )}
          {!isOwner && expense?.owner && <span className="text-ink-soft">Employee: {personName(expense.owner)}</span>}
        </div>

        {!editable && (
          <p className="mb-4 rounded-md bg-paper px-3 py-2 text-sm text-ink-soft">
            {!isOwner
              ? 'You can view this expense but only its owner can change it.'
              : 'This expense is in a submitted or approved report and can’t be changed.'}
          </p>
        )}
        {conflict && (
          <ConflictNotice
            {...conflict}
            onKeep={() => void resolveConflict(true)}
            onDiscard={() => void resolveConflict(false)}
            onLeave={leave}
          />
        )}
        {editable && needsReview && (
          <p className="mb-4 rounded-md bg-ledger-tint px-3 py-2 text-sm text-ledger-dark">
            {extracted
              ? 'Check the details read from the receipt and correct anything that’s wrong, then save to confirm.'
              : expense
                ? 'Check the details, then save to confirm.'
                : 'Enter the details from the receipt, then save.'}
          </p>
        )}

        <ExpenseForm
          key={formKey}
          initial={initial}
          extracted={extracted}
          readOnly={!editable}
          onSubmit={save}
          actions={({ submitting }) =>
            editable ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                <div>
                  {expense ? (
                    <Button variant="danger" onClick={() => setConfirm('delete-expense')} disabled={submitting || working}>
                      Delete expense
                    </Button>
                  ) : (
                    receipt && (
                      <Button variant="danger" onClick={() => setConfirm('delete-receipt')} disabled={submitting || working}>
                        Delete receipt
                      </Button>
                    )
                  )}
                </div>
                <div className="flex gap-2">
                  <Button onClick={() => navigate(returnTo)} disabled={submitting}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" loading={submitting} disabled={working || !!conflict}>
                    {needsReview && (expense || extracted) ? 'Confirm and save' : 'Save expense'}
                  </Button>
                </div>
              </div>
            ) : null
          }
        />
      </Panel>

      <ConfirmDialog
        open={confirm !== null}
        title={
          confirm === 'delete-expense' ? 'Delete this expense?' : confirm === 'delete-receipt' ? 'Delete this receipt?' : 'Remove the receipt?'
        }
        message={
          confirm === 'delete-expense'
            ? receipt
              ? 'The expense and its receipt file will be permanently deleted.'
              : 'The expense will be permanently deleted.'
            : confirm === 'delete-receipt'
              ? 'The receipt file will be permanently deleted.'
              : 'The receipt file will be deleted. The expense details stay as they are.'
        }
        confirmLabel={confirm === 'remove-receipt' ? 'Remove receipt' : 'Delete'}
        destructive
        loading={working}
        onConfirm={runConfirmed}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

function ConflictNotice({
  theirs, mine, deleted, onKeep, onDiscard, onLeave,
}: {
  theirs: Partial<ExpenseInput>;
  mine: Partial<ExpenseInput>;
  deleted: boolean;
  onKeep: () => void;
  onDiscard: () => void;
  onLeave: () => void;
}) {
  const fields = (Object.keys(FIELD_LABELS) as Array<keyof ExpenseInput>).filter((f) => f in theirs || f in mine);
  const lists = useLists();
  const show = (f: keyof ExpenseInput, v: unknown) => {
    if (v === null || v === undefined || v === '') return 'blank';
    if (f === 'category') return lists.categoryName(String(v));
    if (f === 'factory') return lists.factoryName(String(v));
    return typeof v === 'number' ? v.toFixed(2) : String(v);
  };
  return (
    <div className="mb-4 rounded-md bg-warn-tint px-3 py-3 text-sm text-ink" role="alert">
      <p className="font-medium text-warn">
        {deleted ? 'This expense was deleted' : 'This expense changed since you opened it'}
      </p>
      <p className="mt-1">Nothing was saved. {deleted ? 'Copy anything you need from the form before you leave.' : 'Your edits are still in the form.'}</p>
      {!deleted && fields.length > 0 && (
        <table className="mt-2 w-full text-left text-xs">
          <thead>
            <tr>
              <th className="py-1 pr-2 font-semibold">Field</th>
              <th className="py-1 pr-2 font-semibold">Latest</th>
              <th className="py-1 font-semibold">Your edit</th>
            </tr>
          </thead>
          <tbody>
            {fields.map((f) => (
              <tr key={f} className={f in theirs && f in mine ? 'font-semibold text-danger' : ''}>
                <td className="py-1 pr-2">{FIELD_LABELS[f]}</td>
                <td className="break-words py-1 pr-2">{f in theirs ? show(f, theirs[f]) : 'not changed'}</td>
                <td className="break-words py-1">{f in mine ? show(f, mine[f]) : 'not changed'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {deleted ? (
          <Button size="sm" onClick={onLeave}>Leave</Button>
        ) : (
          <>
            <Button size="sm" variant="primary" onClick={onKeep}>Load latest and keep my edits</Button>
            <Button size="sm" onClick={onDiscard}>Discard my edits</Button>
          </>
        )}
      </div>
    </div>
  );
}
