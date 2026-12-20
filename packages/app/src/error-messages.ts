import type { TranslationKey } from 'nsh/i18n';
import { type LocalizedText, text } from './i18n';

/** Stable service codes to the recovery sentence they show. Original errors stay in diagnostics. */
const reasons: Record<string, TranslationKey> = {
  CORE_NOT_IMPLEMENTED: 'errors.code.CORE_NOT_IMPLEMENTED',
  SEARCH_PAGE_INVALID: 'errors.code.SEARCH_PAGE_INVALID',
  UPSTREAM_TIMEOUT: 'errors.code.UPSTREAM_TIMEOUT',
  UPSTREAM_UNAVAILABLE: 'errors.code.UPSTREAM_UNAVAILABLE',
  UPSTREAM_HTTP_ERROR: 'errors.code.UPSTREAM_HTTP_ERROR',
  UPSTREAM_INVALID_DATA: 'errors.code.UPSTREAM_INVALID_DATA',
  SEARCH_VERIFICATION_REQUIRED: 'errors.code.SEARCH_VERIFICATION_REQUIRED',
  UNSUPPORTED_CONTENT_TYPE: 'errors.code.UNSUPPORTED_CONTENT_TYPE',
  LIBRARY_OWNER_CHANGED: 'errors.code.LIBRARY_OWNER_CHANGED',
  LIBRARY_DATABASE_INVALID: 'errors.code.LIBRARY_DATABASE_INVALID',
  SEARCH_HISTORY_DATABASE_INVALID: 'errors.code.SEARCH_HISTORY_DATABASE_INVALID',
  LIBRARY_STORAGE_UNAVAILABLE: 'errors.code.LIBRARY_STORAGE_UNAVAILABLE',
  SEARCH_HISTORY_STORAGE_UNAVAILABLE: 'errors.code.SEARCH_HISTORY_STORAGE_UNAVAILABLE',
  ACCOUNT_FOLLOW_INCOMPLETE: 'errors.code.ACCOUNT_FOLLOW_INCOMPLETE',
  ACCOUNT_FOLLOW_REJECTED: 'errors.code.ACCOUNT_FOLLOW_REJECTED',
  ACCOUNT_FOLLOW_BUSY: 'errors.code.ACCOUNT_FOLLOW_BUSY',
  ACCOUNT_FOLLOW_UNCERTAIN: 'errors.code.ACCOUNT_FOLLOW_UNCERTAIN',
  ACCOUNT_FOLLOW_RESPONSE_INVALID: 'errors.code.ACCOUNT_FOLLOW_RESPONSE_INVALID',
  ACCOUNT_RESERVATION_INCOMPLETE: 'errors.code.ACCOUNT_RESERVATION_INCOMPLETE',
  ACCOUNT_RESERVATION_REJECTED: 'errors.code.ACCOUNT_RESERVATION_REJECTED',
  ACCOUNT_RESERVATION_BUSY: 'errors.code.ACCOUNT_RESERVATION_BUSY',
  ACCOUNT_RESERVATION_UNCERTAIN: 'errors.code.ACCOUNT_RESERVATION_UNCERTAIN',
  ACCOUNT_RESERVATION_RESPONSE_INVALID: 'errors.code.ACCOUNT_RESERVATION_RESPONSE_INVALID',
  PROVIDER_REQUEST_INVALID: 'errors.code.PROVIDER_REQUEST_INVALID',
  PROVIDER_DESCRIPTOR_INVALID: 'errors.code.PROVIDER_DESCRIPTOR_INVALID',
  PROVIDER_PROTOCOL_UNSUPPORTED: 'errors.code.PROVIDER_PROTOCOL_UNSUPPORTED',
  PROVIDER_DUPLICATE: 'errors.code.PROVIDER_DUPLICATE',
  PROVIDER_PLUGIN_INVALID: 'errors.code.PROVIDER_PLUGIN_INVALID',
  PROVIDER_PLUGIN_SIGNATURE_INVALID: 'errors.code.PROVIDER_PLUGIN_SIGNATURE_INVALID',
  PROVIDER_PERMISSION_REQUIRED: 'errors.code.PROVIDER_PERMISSION_REQUIRED',
  PROVIDER_NETWORK_DENIED: 'errors.code.PROVIDER_NETWORK_DENIED',
  PROVIDER_UNSUPPORTED: 'errors.code.PROVIDER_UNSUPPORTED',
  PROVIDER_DISABLED: 'errors.code.PROVIDER_DISABLED',
  PROVIDER_CAPABILITY_UNSUPPORTED: 'errors.code.PROVIDER_CAPABILITY_UNSUPPORTED',
  PROVIDER_INVALID_DATA: 'errors.code.PROVIDER_INVALID_DATA',
  PROVIDER_UNAVAILABLE: 'errors.code.PROVIDER_UNAVAILABLE',
  PROVIDER_TIMEOUT: 'errors.code.PROVIDER_TIMEOUT',
};

/**
 * Maps stable error categories to localized text resolved at render time; arbitrary service
 * messages never become product copy. Cancellation shows nothing.
 */
export function errorMessage(error: unknown, operation: TranslationKey): LocalizedText | undefined {
  if (error === undefined || error === null || error === '') return undefined;
  const failure = error as { code?: unknown; status?: unknown; name?: unknown };
  if (failure.name === 'AbortError' || failure.code === 'ABORT_ERR') return undefined;
  const reason = typeof failure.code === 'string' ? reasons[failure.code] : undefined;
  if (reason) {
    return text('errors.withReason', { operation: text(operation), reason: text(reason) });
  }
  if (failure.status === 401) {
    return text('errors.withReason', {
      operation: text(operation),
      reason: text('errors.status.unauthorized'),
    });
  }
  if (failure.status === 403) {
    return text('errors.withReason', {
      operation: text(operation),
      reason: text('errors.status.forbidden'),
    });
  }
  if (failure.status === 429) {
    return text('errors.withReason', {
      operation: text(operation),
      reason: text('errors.status.rateLimited'),
    });
  }
  if (typeof failure.status === 'number' && failure.status >= 500) {
    return text('errors.withReason', {
      operation: text(operation),
      reason: text('errors.status.unavailable'),
    });
  }
  return text('errors.retry', { operation: text(operation) });
}
