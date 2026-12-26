// extract-receipt — reads an uploaded receipt with Claude and stores the result.
//
// Flow:
//   1. Verify the caller's JWT and that they own the receipt (via RLS).
//   2. Atomically claim the receipt (prevents duplicate concurrent extraction).
//   3. Download the file from private storage and send it to the Claude API
//      with a JSON-schema structured output.
//   4. Validate the response, save the original output on the receipt, and
//      create/update the linked expense (not yet reviewed) as the user.
//
// Security: the API key stays in server env vars; receipt contents and model
// output are never written to logs.

import { Buffer } from 'node:buffer';
import { corsHeaders, json, requireEnv, UUID_PATTERN } from '../_shared/http.ts';
import { getCaller, serviceClient } from '../_shared/supabase.ts';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import {
  type ExtractedFields,
  buildReceiptJsonSchema,
  EXTRACTION_SYSTEM_PROMPT,
  EXTRACTION_USER_PROMPT,
  validateExtraction,
} from '../_shared/extraction.ts';

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';
const REQUEST_TIMEOUT_MS = 90_000;
const STALE_CLAIM_SECONDS = 300;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // Claude API per-image limit

const MODEL = Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-sonnet-4-6';
const CATEGORIES = (Deno.env.get('EXPENSE_CATEGORIES') ?? 'Meals,Travel,Office Supplies,Other')
  .split(',')
  .map((c) => c.trim())
  .filter(Boolean);

/** An error whose message is safe to show to the user. */
class UserFacingError extends Error {}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const caller = await getCaller(req);
  if (!caller) return json({ error: 'You need to sign in again.' }, 401);

  let receiptId: unknown;
  try {
    ({ receiptId } = await req.json());
  } catch {
    return json({ error: 'Invalid request body.' }, 400);
  }
  if (typeof receiptId !== 'string' || !UUID_PATTERN.test(receiptId)) {
    return json({ error: 'Invalid receipt id.' }, 400);
  }

  // RLS: only returns the row if the caller may see it; then require ownership.
  const { data: receipt } = await caller.client
    .from('receipts')
    .select('id, user_id, storage_path, mime_type, size_bytes')
    .eq('id', receiptId)
    .maybeSingle();
  if (!receipt || receipt.user_id !== caller.user.id) {
    return json({ error: 'Receipt not found.' }, 404);
  }

  const admin = serviceClient();
  const { data: claimed, error: claimError } = await admin.rpc('claim_receipt_extraction', {
    p_receipt_id: receiptId,
    p_stale_seconds: STALE_CLAIM_SECONDS,
  });
  if (claimError) {
    console.error('extract-receipt: claim failed', { receiptId, code: claimError.code });
    return json({ error: 'Could not start extraction. Try again.' }, 500);
  }
  if (!claimed) {
    return json({ error: 'Extraction is already running or finished for this receipt.' }, 409);
  }

  try {
    if (receipt.mime_type !== 'application/pdf' && receipt.size_bytes > MAX_IMAGE_BYTES) {
      throw new UserFacingError(
        'This image is larger than 5 MB, which is too large to read automatically. Enter the details manually or upload a smaller photo.',
      );
    }

    const { data: file, error: downloadError } = await admin.storage
      .from('receipts')
      .download(receipt.storage_path);
    if (downloadError || !file) throw new UserFacingError('The receipt file could not be read from storage.');

    const base64 = Buffer.from(await file.arrayBuffer()).toString('base64');
    const raw = await callClaude(base64, receipt.mime_type);

    const outcome = validateExtraction(raw, { categories: CATEGORIES });
    if (!outcome.ok) throw new UserFacingError('The AI response could not be validated. Try again or enter the details manually.');
    const { fields, warnings } = outcome.result;

    // Create or refresh the expense as the user (RLS + triggers apply).
    await upsertExpense(caller.client, receiptId, fields);

    const { error: saveError } = await admin
      .from('receipts')
      .update({
        extraction_status: 'completed',
        extraction_error: null,
        extracted: { fields, warnings, model: MODEL, extracted_at: new Date().toISOString() },
      })
      .eq('id', receiptId);
    if (saveError) throw new Error('Failed to save extraction result');

    return json({ status: 'completed', fields, warnings });
  } catch (err) {
    const message =
      err instanceof UserFacingError
        ? err.message
        : 'Extraction failed. Try again, or enter the details manually.';
    // Log only non-sensitive context — never receipt contents or model output.
    console.error('extract-receipt: failed', {
      receiptId,
      kind: err instanceof UserFacingError ? 'user' : 'internal',
      error: err instanceof Error ? err.name : 'unknown',
    });
    await admin
      .from('receipts')
      .update({ extraction_status: 'failed', extraction_error: message })
      .eq('id', receiptId);
    return json({ status: 'failed', error: message }, 422);
  }
});

async function callClaude(base64: string, mimeType: string): Promise<unknown> {
  const apiKey = requireEnv('ANTHROPIC_API_KEY');

  const fileBlock =
    mimeType === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64 } }
      : { type: 'image', source: { type: 'base64', media_type: mimeType, data: base64 } };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(ANTHROPIC_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': ANTHROPIC_VERSION,
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1024,
        system: EXTRACTION_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: [fileBlock, { type: 'text', text: EXTRACTION_USER_PROMPT }] }],
        output_config: {
          format: { type: 'json_schema', schema: buildReceiptJsonSchema(CATEGORIES) },
        },
      }),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new UserFacingError('The AI service took too long to respond. Try again.');
    }
    throw new UserFacingError('Could not reach the AI service. Try again.');
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    // Drain the body without logging it.
    await response.body?.cancel();
    console.error('extract-receipt: Claude API error', { status: response.status });
    if (response.status === 429 || response.status === 529 || response.status >= 500) {
      throw new UserFacingError('The AI service is busy. Try again in a moment.');
    }
    if (response.status === 400 || response.status === 413) {
      throw new UserFacingError('The AI service could not process this file. Enter the details manually.');
    }
    throw new UserFacingError('The AI service rejected the request. Contact your administrator.');
  }

  const payload = await response.json();
  if (payload.stop_reason === 'refusal') {
    throw new UserFacingError('The AI service declined to read this file. Enter the details manually.');
  }
  if (payload.stop_reason === 'max_tokens') {
    throw new UserFacingError('The AI response was incomplete. Try again.');
  }
  const text = (payload.content ?? []).find((b: { type: string }) => b.type === 'text')?.text;
  if (typeof text !== 'string') throw new UserFacingError('The AI response was empty. Try again.');

  try {
    return JSON.parse(text);
  } catch {
    throw new UserFacingError('The AI response was not valid JSON. Try again.');
  }
}

async function upsertExpense(client: SupabaseClient, receiptId: string, fields: ExtractedFields) {
  const values = {
    merchant: fields.merchant,
    transaction_date: fields.transaction_date,
    currency: fields.currency,
    subtotal: fields.subtotal,
    tax: fields.tax,
    tip: fields.tip,
    discount: fields.discount,
    total: fields.total,
    category: fields.category,
  };

  const { data: existing } = await client
    .from('expenses')
    .select('id, reviewed, report_id')
    .eq('receipt_id', receiptId)
    .maybeSingle();

  if (!existing) {
    const { error } = await client
      .from('expenses')
      .insert({ ...values, receipt_id: receiptId, reviewed: false });
    if (error) throw new Error('Failed to create expense');
    return;
  }

  // Never overwrite an expense the user has already confirmed.
  if (existing.reviewed) return;

  const { error } = await client.from('expenses').update(values).eq('id', existing.id);
  if (error) throw new Error('Failed to update expense');
}
