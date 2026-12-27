import { RECEIPTS_BUCKET, SIGNED_URL_TTL_SECONDS } from '@/config/app';
import { extensionFor, resolveMimeType, sha256Hex } from '@/lib/files';
import { supabase } from '@/lib/supabase';
import type { Expense, Receipt } from '@/types';
import { fetchAll } from './fetchAll';
import { invokeFunction } from './functions';

export type ReceiptLinkedExpense = Pick<
  Expense,
  'id' | 'version' | 'reviewed' | 'report_id' | 'merchant' | 'total' | 'currency' | 'transaction_date'
>;
export interface ReceiptWithExpense extends Receipt {
  expense: ReceiptLinkedExpense | null;
}

const RECEIPT_SELECT =
  '*, expense:expenses!expenses_receipt_id_user_id_fkey(id, version, reviewed, report_id, merchant, total, currency, transaction_date)';

function normalize(row: Record<string, unknown>): ReceiptWithExpense {
  const exp = row.expense as ReceiptLinkedExpense | ReceiptLinkedExpense[] | null;
  return { ...(row as unknown as Receipt), expense: Array.isArray(exp) ? (exp[0] ?? null) : exp };
}

export async function listReceipts(ownerId: string): Promise<ReceiptWithExpense[]> {
  const rows = await fetchAll<{ id: string; created_at: string }>((after, size) => {
    let query = supabase.from('receipts').select(RECEIPT_SELECT).eq('user_id', ownerId).order('id').limit(size);
    if (after) query = query.gt('id', after);
    return query;
  });
  return rows
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((row) => normalize(row as unknown as Record<string, unknown>));
}

export async function getReceipt(id: string): Promise<ReceiptWithExpense | null> {
  const { data, error } = await supabase.from('receipts').select(RECEIPT_SELECT).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? normalize(data) : null;
}

export async function findDuplicateReceipt(ownerId: string, sha256: string): Promise<Receipt | null> {
  const { data, error } = await supabase
    .from('receipts')
    .select('*')
    .eq('user_id', ownerId)
    .eq('sha256', sha256)
    .limit(1);
  if (error) throw error;
  return (data?.[0] as Receipt) ?? null;
}

/** Upload a file to private storage and register it. Does not start extraction. */
export async function uploadReceipt(ownerId: string, file: File, sha256?: string): Promise<Receipt> {
  const mime = resolveMimeType(file);
  if (!mime) throw new Error('Unsupported file type.');
  const hash = sha256 ?? (await sha256Hex(file));
  const id = crypto.randomUUID();
  const path = `${ownerId}/${id}${extensionFor(mime)}`;

  const { error: uploadError } = await supabase.storage
    .from(RECEIPTS_BUCKET)
    .upload(path, file, { contentType: mime, upsert: false });
  if (uploadError) throw new Error('The file could not be uploaded. Try again.');

  const { data, error } = await supabase
    .from('receipts')
    .insert({
      id,
      storage_path: path,
      file_name: file.name.slice(0, 255) || 'receipt',
      mime_type: mime,
      size_bytes: file.size,
      sha256: hash,
    })
    .select('*')
    .single();

  if (error) {
    await supabase.storage.from(RECEIPTS_BUCKET).remove([path]);
    throw error;
  }
  return data as Receipt;
}

export interface ExtractionResponse {
  status: 'completed' | 'failed';
  warnings?: string[];
  error?: string;
}

export async function startExtraction(receiptId: string): Promise<ExtractionResponse> {
  return invokeFunction<ExtractionResponse>('extract-receipt', { receiptId });
}

export async function getSignedReceiptUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(RECEIPTS_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error || !data) throw new Error('Could not load the receipt preview.');
  return data.signedUrl;
}

/** Delete the receipt record, then its file. */
export async function deleteReceipt(receipt: Pick<Receipt, 'id' | 'storage_path'>): Promise<void> {
  const { data, error } = await supabase.from('receipts').delete().eq('id', receipt.id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('This receipt is part of a submitted report and cannot be deleted.');
  await supabase.storage.from(RECEIPTS_BUCKET).remove([receipt.storage_path]);
}
