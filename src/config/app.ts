// Application configuration. Change file rules and limits here.
// Categories and factories are in the database and edited on the Admin page.

export const ACCEPTED_FILE_TYPES: Record<string, string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'application/pdf': ['.pdf'],
};

export const MAX_UPLOAD_MB = Number(import.meta.env.VITE_MAX_UPLOAD_MB ?? 10) || 10;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

export const RECEIPTS_BUCKET = 'receipts';
export const SIGNED_URL_TTL_SECONDS = 300;

/** Currencies offered first in the currency picker; any ISO code can be typed. */
export const COMMON_CURRENCIES = ['CAD', 'USD', 'EUR', 'GBP', 'AUD', 'JPY', 'MXN', 'INR'];
export const DEFAULT_CURRENCY = 'CAD';

/**
 * Automatic receipt reading (AI). Off unless VITE_RECEIPT_READING is "on", because
 * it needs the extract-receipt Edge Function and an API key. When off, receipts go
 * straight to manual entry and nothing calls, waits for or mentions reading.
 */
export const RECEIPT_READING = import.meta.env.VITE_RECEIPT_READING === 'on';

export const EXTRACTION_POLL_INTERVAL_MS = 3000;
export const EXTRACTION_POLL_TIMEOUT_MS = 120_000;
