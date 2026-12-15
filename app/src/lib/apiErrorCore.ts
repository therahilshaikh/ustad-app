/**
 * Pure classification of API failures (no React Native imports, so `node --test` can run it).
 * Used by startup and route guards so a failed capability fetch is not shown as "access denied".
 */
export type ErrorKind = 'missing_schema' | 'unauthenticated' | 'denied' | 'service' | 'unknown';

export interface ErrorInfo {
  status: number; // HTTP status, 0 = no response
  code?: string; // PostgREST / Postgres error code
  serverMessage?: string;
}

// PGRST202 = function not in schema cache, 42883 = undefined function, 42P01 = undefined table.
const MISSING_SCHEMA = new Set(['PGRST202', '42883', '42P01']);
// Exact message raised by the db functions when current_uid() is null (db/schema.sql).
const NOT_SIGNED_IN = 'not signed in';
const SERVICE_STATUS = new Set([502, 503, 504, 520, 522, 524]);

export function classifyError(e: ErrorInfo): ErrorKind {
  const code = e.code?.toUpperCase();
  if (code && MISSING_SCHEMA.has(code)) return 'missing_schema';
  if (e.status === 401) return 'unauthenticated';
  // P0001 is any `raise exception`; only the known not-signed-in message means identity failed.
  if (code === 'P0001' && e.serverMessage?.trim().toLowerCase() === NOT_SIGNED_IN) return 'unauthenticated';
  if (e.status === 403 || code === '42501') return 'denied';
  if (e.status === 0 || e.status >= 500 || SERVICE_STATUS.has(e.status)) return 'service';
  return 'unknown';
}

/** Short code safe to show on screen: status plus a well-formed error code, never server text. */
export function errorTag(e: ErrorInfo): string {
  const code = e.code && /^[A-Z0-9]{5,8}$/i.test(e.code) ? ` ${e.code.toUpperCase()}` : '';
  return `${e.status || 'network'}${code}`;
}
