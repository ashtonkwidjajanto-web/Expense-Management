import { useEffect, useState } from 'react';
import { getSignedReceiptUrl } from '@/data/receipts';
import { Spinner } from '@/components/ui/Spinner';
import type { Receipt } from '@/types';

/** Shows an image or PDF receipt via a short-lived signed URL. */
export function ReceiptPreview({ receipt }: { receipt: Pick<Receipt, 'storage_path' | 'mime_type' | 'file_name'> }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setUrl(null);
    setError(null);
    getSignedReceiptUrl(receipt.storage_path)
      .then((u) => active && setUrl(u))
      .catch((e: Error) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [receipt.storage_path]);

  if (error) {
    return <div className="flex h-64 items-center justify-center text-sm text-danger">{error}</div>;
  }
  if (!url) {
    return (
      <div className="flex h-64 items-center justify-center text-ink-faint">
        <Spinner />
      </div>
    );
  }

  return (
    <div>
      {receipt.mime_type === 'application/pdf' ? (
        <iframe src={url} title={`Receipt ${receipt.file_name}`} className="h-[32rem] w-full rounded-md border border-line bg-white" />
      ) : (
        <img src={url} alt={`Receipt ${receipt.file_name}`} className="mx-auto max-h-[40rem] w-auto rounded-md border border-line bg-white object-contain" />
      )}
      <div className="mt-2 flex items-center justify-between text-xs text-ink-faint">
        <span className="truncate">{receipt.file_name}</span>
        <a href={url} target="_blank" rel="noreferrer noopener" className="link shrink-0">
          Open full size
        </a>
      </div>
    </div>
  );
}
