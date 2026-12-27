import { useCallback, useRef, useState } from 'react';
import { RECEIPT_READING } from '@/config/app';
import { findDuplicateReceipt, startExtraction, uploadReceipt } from '@/data/receipts';
import { errorMessage } from '@/lib/errors';
import { sha256Hex, validateReceiptFile } from '@/lib/files';

export type UploadStage = 'checking' | 'duplicate' | 'uploading' | 'extracting' | 'done' | 'failed' | 'invalid' | 'skipped';

export interface UploadItem {
  key: string;
  name: string;
  stage: UploadStage;
  message?: string;
  receiptId?: string;
  warnings?: string[];
}

const CONCURRENCY = 3;

export function useReceiptUpload(ownerId: string, onChange?: () => void) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const files = useRef(new Map<string, { file: File; hash: string }>());

  const update = useCallback((key: string, patch: Partial<UploadItem>) => {
    setItems((list) => list.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  }, []);

  const uploadAndExtract = useCallback(
    async (key: string) => {
      const entry = files.current.get(key);
      if (!entry) return;
      try {
        update(key, { stage: 'uploading', message: undefined });
        const receipt = await uploadReceipt(ownerId, entry.file, entry.hash);
        if (!RECEIPT_READING) {
          update(key, { stage: 'done', receiptId: receipt.id });
          return;
        }
        update(key, { stage: 'extracting', receiptId: receipt.id });
        onChange?.();
        try {
          const result = await startExtraction(receipt.id);
          if (result.status === 'completed') {
            update(key, { stage: 'done', warnings: result.warnings });
          } else {
            update(key, { stage: 'failed', message: result.error ?? 'Extraction failed.' });
          }
        } catch (err) {
          update(key, { stage: 'failed', message: errorMessage(err, 'Extraction failed. You can retry or enter details manually.') });
        }
      } catch (err) {
        update(key, { stage: 'failed', message: errorMessage(err, 'Upload failed. Try again.') });
      } finally {
        onChange?.();
      }
    },
    [ownerId, onChange, update],
  );

  const prepare = useCallback(
    async (key: string, file: File): Promise<boolean> => {
      const invalid = validateReceiptFile(file);
      if (invalid) {
        update(key, { stage: 'invalid', message: invalid });
        return false;
      }
      const hash = await sha256Hex(file);
      files.current.set(key, { file, hash });
      try {
        const dup = await findDuplicateReceipt(ownerId, hash);
        if (dup) {
          update(key, {
            stage: 'duplicate',
            message: `You already uploaded this file (${dup.file_name}).`,
          });
          return false;
        }
      } catch {
        /* duplicate check is advisory; continue */
      }
      return true;
    },
    [ownerId, update],
  );

  const addFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList).map((file) => ({
        key: crypto.randomUUID(),
        file,
      }));
      if (incoming.length === 0) return;
      setItems((list) => [
        ...incoming.map(({ key, file }) => ({ key, name: file.name, stage: 'checking' as const })),
        ...list,
      ]);

      const queue = [...incoming];
      const worker = async () => {
        while (queue.length) {
          const next = queue.shift()!;
          if (await prepare(next.key, next.file)) await uploadAndExtract(next.key);
        }
      };
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
    },
    [prepare, uploadAndExtract],
  );

  const confirmDuplicate = useCallback((key: string) => void uploadAndExtract(key), [uploadAndExtract]);
  const skip = useCallback((key: string) => {
    files.current.delete(key);
    update(key, { stage: 'skipped', message: undefined });
  }, [update]);
  const clearFinished = useCallback(() => {
    setItems((list) => list.filter((it) => !['done', 'skipped', 'invalid'].includes(it.stage)));
  }, []);

  const busy = items.some((it) => ['checking', 'uploading', 'extracting'].includes(it.stage));

  return { items, addFiles, confirmDuplicate, skip, clearFinished, busy };
}
