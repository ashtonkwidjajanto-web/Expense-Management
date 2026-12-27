import { useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { MAX_UPLOAD_MB, RECEIPT_READING } from '@/config/app';
import { ACCEPT_ATTRIBUTE } from '@/lib/files';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { useReceiptUpload, type UploadItem, type UploadStage } from './useReceiptUpload';

const STAGE_LABEL: Record<UploadStage, string> = {
  checking: 'Checking…',
  duplicate: 'Possible duplicate',
  uploading: 'Uploading…',
  extracting: 'Reading receipt…',
  done: RECEIPT_READING ? 'Ready to review' : 'Uploaded',
  failed: 'Needs attention',
  invalid: 'Not uploaded',
  skipped: 'Skipped',
};

const STAGE_STEP: Partial<Record<UploadStage, number>> = { checking: 1, uploading: 2, extracting: 3, done: 4 };

export function UploadDropzone({ ownerId, onChange, compact = false }: { ownerId: string; onChange?: () => void; compact?: boolean }) {
  const { items, addFiles, confirmDuplicate, skip, clearFinished, busy } = useReceiptUpload(ownerId, onChange);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length) void addFiles(e.dataTransfer.files);
  }

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`rounded-lg border-2 border-dashed bg-white text-center transition-colors ${
          dragging ? 'border-ledger bg-ledger-tint' : 'border-line'
        } ${compact ? 'px-4 py-6' : 'px-6 py-10'}`}
      >
        <p className="font-medium text-ink">Drop receipts here</p>
        <p className="mt-1 text-sm text-ink-soft">JPG, PNG or PDF, up to {MAX_UPLOAD_MB} MB each.{' '}
          {RECEIPT_READING ? 'Details are read automatically, except from photos over 5 MB.' : 'Then enter the details from each one.'}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={() => fileInput.current?.click()}>
            Choose files
          </Button>
          <Button className="sm:hidden" onClick={() => cameraInput.current?.click()}>
            Take photo
          </Button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT_ATTRIBUTE}
          multiple
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            if (e.target.files) void addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={cameraInput}
          type="file"
          accept="image/jpeg,image/png"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            if (e.target.files) void addFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {items.length > 0 && (
        <div className="mt-3 rounded-lg border border-line bg-white" aria-live="polite">
          <ul className="divide-y divide-line/70">
            {items.map((item) => (
              <UploadRow key={item.key} item={item} onConfirm={() => confirmDuplicate(item.key)} onSkip={() => skip(item.key)} />
            ))}
          </ul>
          {!busy && (
            <div className="flex justify-end border-t border-line px-3 py-2">
              <Button size="sm" variant="ghost" onClick={clearFinished}>
                Clear finished
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function UploadRow({ item, onConfirm, onSkip }: { item: UploadItem; onConfirm: () => void; onSkip: () => void }) {
  const step = STAGE_STEP[item.stage];
  const working = item.stage === 'checking' || item.stage === 'uploading' || item.stage === 'extracting';
  const tone =
    item.stage === 'done' ? 'text-ledger' : item.stage === 'failed' || item.stage === 'invalid' ? 'text-danger' : item.stage === 'duplicate' ? 'text-warn' : 'text-ink-soft';

  return (
    <li className="px-3 py-3 text-sm">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-ink">{item.name}</p>
          <p className={`mt-0.5 flex items-center gap-1.5 text-xs ${tone}`}>
            {working && <Spinner className="h-3 w-3" />}
            {STAGE_LABEL[item.stage]}
            {item.message && <span className="text-ink-soft">— {item.message}</span>}
          </p>
        </div>
        {item.receiptId && (item.stage === 'done' || item.stage === 'failed') && (
          <Link to={`/receipts/${item.receiptId}`} className="link shrink-0 text-sm">
            {item.stage !== 'done' ? 'Open' : RECEIPT_READING ? 'Review' : 'Enter details'}
          </Link>
        )}
        {item.stage === 'duplicate' && (
          <div className="flex shrink-0 gap-2">
            <Button size="sm" onClick={onSkip}>
              Skip
            </Button>
            <Button size="sm" variant="primary" onClick={onConfirm}>
              Upload anyway
            </Button>
          </div>
        )}
      </div>
      {step !== undefined && (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={4} aria-valuenow={step} aria-label={`${item.name} progress`}>
          <div className="h-full rounded-full bg-ledger transition-all duration-500" style={{ width: `${(step / 4) * 100}%` }} />
        </div>
      )}
      {item.warnings && item.warnings.length > 0 && (
        <p className="mt-1.5 text-xs text-warn">{item.warnings.length} thing{item.warnings.length > 1 ? 's' : ''} to check when reviewing.</p>
      )}
    </li>
  );
}
