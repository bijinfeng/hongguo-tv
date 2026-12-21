import type { Drama, Episode, ProviderDescriptor } from '../../core-client/src/index';

export const HONGGUO_PROVIDER_ID = 'hongguo';

export const providerId = (value?: { provider_id?: string }) =>
  value?.provider_id ?? HONGGUO_PROVIDER_ID;

export const dramaIdentity = (drama: Drama) => `${providerId(drama)}:${drama.series_id}`;
export const dramaIdentityMaybe = (drama?: Drama) => (drama ? dramaIdentity(drama) : '');

export const episodeIdentity = (drama: Drama, episode: Episode) =>
  `${dramaIdentity(drama)}:${episode.video_id}`;

/** A saved or selected episode matches only within the same Provider namespace. */
export const episodeMatches = (
  episode: Episode,
  candidate?: { provider_id?: string; video_id?: string },
) =>
  !!candidate?.video_id
  && providerId(episode) === (candidate.provider_id ?? 'hongguo')
  && episode.video_id === candidate.video_id;

export const actorIdentity = (provider: string, actorId: string) => `${provider}:${actorId}`;

export function validNativeId(provider: string, value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.trim() !== value) return false;
  if (provider === HONGGUO_PROVIDER_ID) return /^(?=.*[1-9])[0-9]{1,32}$/.test(value);
  const length = Array.from(value).length;
  return length <= 256 && !Array.from(value).some((char) => /\p{Cc}/u.test(char));
}

export const validSeriesId = (providerId: string, value: unknown) =>
  validNativeId(providerId, value);

export const validEpisodeId = (providerId: string, value: unknown) =>
  validNativeId(providerId, value);

export const validActorId = (providerId: string, value: unknown) =>
  validNativeId(providerId, value);

/** Split the namespace from an opaque native identity without constraining the native suffix. */
export function splitContentIdentity(identity: string): {
  providerId: string;
  nativeId: string;
} {
  const separator = identity.indexOf(':');
  if (separator < 1 || separator === identity.length - 1) {
    return { providerId: HONGGUO_PROVIDER_ID, nativeId: identity };
  }
  return {
    providerId: identity.slice(0, separator),
    nativeId: identity.slice(separator + 1),
  };
}

export const providerHasRoute = (provider: ProviderDescriptor) =>
  provider.routes.some((route) => route.enabled);
