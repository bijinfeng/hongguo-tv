import type { FollowItem } from '../../../../core-client/src/index';
import type { Store } from '../../store';
export { followCaption } from '../following-caption';

/** Read-only following projections and commands over the existing Store controller. */
export function createFollowingPageModel(props: { store: Pick<Store, 'follow' | 'account'> }) {
  const follow = props.store.follow;
  return {
    follow,
    items: () => follow.snapshot()?.items ?? [],
    signedIn: () => props.store.account()?.logged_in === true,
    blocked: () => follow.busy() || follow.stale(),
    pending: (seriesId: string) =>
      follow.mutation()?.series_id === seriesId && follow.mutation()?.state === 'pending',
    mutationPending: () => follow.mutation()?.state === 'pending',
    refresh: () => follow.refresh(),
    setFollowing: (seriesId: string, value: boolean) => follow.set(seriesId, value),
  };
}

export type FollowingPageModel = ReturnType<typeof createFollowingPageModel>;
export type { FollowItem };
