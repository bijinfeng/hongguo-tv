import type { Drama, SeriesActor } from '../../../../core-client/src/index';
import { dramaIdentity, HONGGUO_PROVIDER_ID } from '../../content-identity';

/** Related work identity survives reflow but never crosses a provider or content family. */
export const detailDramaKey = (drama: Drama) =>
  JSON.stringify([dramaIdentity(drama), drama.content_type ?? '']);

/** Cast entries without upstream IDs remain distinct and readable in their original order. */
export const detailActorKey = (actor: SeriesActor, index: number) =>
  JSON.stringify([
    actor.provider_id ?? HONGGUO_PROVIDER_ID,
    actor.actor_id ?? '',
    actor.name,
    index,
  ]);
