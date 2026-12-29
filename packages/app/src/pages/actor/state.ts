import { type ActorWorksResult, captureRequest } from '../../../../core-client/src/index';
import { lifecycle, resource } from 'nsh';

import { actorName } from '../../content-labels';
import type { Store } from '../../store';
import { windowVisible } from '../../window-visibility';

export type ActorPageProps = {
  store: Store;
  providerId: string;
  actorId: string;
  title: string;
  /** The owning NavPage's live activity, including duplicate retained entity routes. */
  active: () => boolean;
};

export type ActorPageState = ReturnType<typeof createActorPageState>;

/** Owns the actor request and its identity-bound snapshot; target pages own work selection/input. */
export function createActorPageState(props: ActorPageProps) {
  const request = captureRequest();
  const active = () => props.active();
  const result = resource(
    () =>
      active() && windowVisible(lifecycle())
        ? `${props.providerId}:${props.actorId}`
        : undefined,
    (_id, { signal }) =>
      request<ActorWorksResult>(
        `/api/v1/actors/works?actor_id=${encodeURIComponent(props.actorId)}&provider_id=${
          encodeURIComponent(props.providerId)
        }`,
        signal,
      ),
  );
  const data = () => result();
  const name = () => actorName(data()?.actor.name || props.title);
  const loading = () => result.loading() && !data();
  const empty = () => data()?.items.length === 0;
  const error = () => result.error();
  return {
    store: props.store,
    actorId: props.actorId,
    title: () => props.title,
    active,
    result,
    data,
    name,
    loading,
    empty,
    error,
    open(drama: Parameters<Store['open']>[0], restore: () => void) {
      if (!active()) return;
      props.store.open(drama, () => {
        if (active()) restore();
      });
    },
  };
}
