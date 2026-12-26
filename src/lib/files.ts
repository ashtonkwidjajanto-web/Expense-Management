import { ACCEPTED_FILE_TYPES, MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from '@/config/app';

export const ACCEPT_ATTRIBUTE = Object.entries(ACCEPTED_FILE_TYPES)
  .flatMap(([mime, exts]) => [mime, ...exts])
  .join(',');

/** Resolve the MIME type from the browser type or, failing that, the extension. */
export function resolveMimeType(file: { name: string; type: string }): string | null {
  if (file.type && ACCEPTED_FILE_TYPES[file.type]) return file.type;
  const ext = `.${file.name.split('.').pop()?.toLowerCase() ?? ''}`;
  const match = Object.entries(ACCEPTED_FILE_TYPES).find(([, exts]) => exts.includes(ext));
  return match ? match[0] : null;
}

export function validateReceiptFile(file: { name: string; type: string; size: number }): string | null {
  const mime = resolveMimeType(file);
  if (!mime) return 'Only JPG, PNG and PDF files are supported.';
  if (file.size === 0) return 'This file is empty.';
  if (file.size > MAX_UPLOAD_BYTES) return `Files must be ${MAX_UPLOAD_MB} MB or smaller.`;
  return null;
}

export function extensionFor(mime: string): string {
  return ACCEPTED_FILE_TYPES[mime]?.[0] ?? '';
}

export async function sha256Hex(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
