import { type ActorWorksResult, captureRequest } from '../../../../core-client/src/index';
import { lifecycle, resource, signal, type ViewRef } from 'nsh';

import { actorName } from '../../content-labels';
import type { Store } from '../../store';
import { windowVisible } from '../../window-visibility';

export type ActorPageProps = {
  store: Store;
  providerId: string;
  actorId: string;
  title: string;
  active: boolean;
};

export type ActorPageState = ReturnType<typeof createActorPageState>;

/**
 * Owns the actor request, its identity-bound snapshot and selected work. Target pages only arrange
 * the profile and PosterPage around this state.
 */
export function createActorPageState(props: ActorPageProps) {
  const request = captureRequest();
  const selected = signal('');
  let back: ViewRef | undefined;
  const result = resource(
    () =>
      props.active && windowVisible(lifecycle())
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
  const active = () => props.active;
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
    selected,
    setBack(ref: ViewRef) {
      back = ref;
    },
    focusBack() {
      back?.focus();
    },
    onNavigate: props.store.noteFocusIntent,
    focusGuard: props.store.focusGuard,
    open(drama: Parameters<Store['open']>[0], restore: () => void) {
      selected.set(`${drama.provider_id ?? props.providerId}:${drama.series_id}`);
      props.store.open(drama, restore);
    },
  };
}
