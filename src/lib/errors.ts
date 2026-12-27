// Turn Supabase / network errors into messages that are safe to show users.

/** The record changed or disappeared after it was loaded. Nothing was saved. */
export class ConflictError extends Error {}

export function isConflict(err: unknown): boolean {
  return err instanceof ConflictError || (err as MaybePgError | null)?.code === 'PT409';
}

interface MaybePgError {
  message?: string;
  code?: string;
  details?: string;
}

const FRIENDLY_BY_CODE: Record<string, string> = {
  '23505': 'This item already exists.',
  '23514': 'Some values are not valid. Check the form and try again.',
  '23503': 'A related item no longer exists. Refresh and try again.',
  PGRST116: 'This item could not be found.',
};

export function errorMessage(err: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (!err) return fallback;
  if (typeof err === 'string') return err;
  const e = err as MaybePgError;
  // Errors we throw ourselves carry user-facing messages.
  if (err instanceof Error && err.name === 'Error' && !e.code && err.message) return err.message;
  if (e.code && FRIENDLY_BY_CODE[e.code]) return FRIENDLY_BY_CODE[e.code];
  // Messages raised by our own database functions/triggers (P0001, 42501
  // with custom text) are written for users.
  if ((e.code === 'P0001' || e.code === 'PT409' || e.code === 'P0002' || e.code === '42501') && e.message) {
    if (/permission denied|row-level security/i.test(e.message)) {
      return 'You do not have permission to do that.';
    }
    return e.message;
  }
  if (e.message && /failed to fetch|network/i.test(e.message)) {
    return 'Could not reach the server. Check your connection.';
  }
  return fallback;
}

/**
 * Message for a failed load. Adds the short error code, if there is one, so a
 * problem can be reported and traced. Never includes the database's own message.
 */
export function loadErrorMessage(err: unknown): string {
  const message = errorMessage(err, 'Could not load data.');
  const code = (err as MaybePgError | null)?.code;
  return code && /^[A-Z0-9]{3,10}$/.test(code) ? `${message} Reference: ${code}` : message;
}
