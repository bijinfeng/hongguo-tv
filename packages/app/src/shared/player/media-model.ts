import type { play } from '../../../../core-client/src/index';

export type Media = Awaited<ReturnType<typeof play>>;
export type Representation = { info: Media; revision: number };
export type VideoFailure = { code?: string; message?: string };

/** Service failures, not presentation or host-specific recovery choices. */
export const prepareErrorCodes = new Set([
  'INVALID_PLAYBACK_QUERY',
  'UNSUPPORTED_CONTENT_TYPE',
  'PLAYBACK_ACCESS_DENIED',
  'PLAYBACK_IDENTITY_MISMATCH',
  'PLAYBACK_INVALID_MODEL',
  'PLAYBACK_INVALID_MEDIA',
  'PLAYBACK_MEDIA_TOO_LARGE',
  'PLAYBACK_MEDIA_CHANGED',
  'PLAYBACK_STORAGE_FAILED',
  'PLAYBACK_SOURCE_EMPTY',
  'PLAYBACK_UNSUPPORTED_MEDIA',
  'PLAYBACK_UNSUPPORTED_MEDIA_KIND',
  'PLAYBACK_QUALITY_UNAVAILABLE',
  'PLAYBACK_TIMEOUT',
  'PLAYBACK_UPSTREAM_UNAVAILABLE',
  'PLAYBACK_CONFIGURATION_ERROR',
  'PLAYBACK_RESOURCE_EXPIRED',
  'PLAYBACK_CAPACITY_REACHED',
  'CORE_RESPONSE_INVALID',
  'CORE_REQUEST_FAILED',
  'CORE_NOT_IMPLEMENTED',
]);

export const videoErrorCodes = new Set([
  'ERR_ACCESS_DENIED',
  'ERR_FEATURE_UNAVAILABLE_ON_PLATFORM',
]);
