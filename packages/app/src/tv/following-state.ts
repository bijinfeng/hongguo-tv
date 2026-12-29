import { cleanup, effect, type ViewRef } from 'nsh';

import type { Store } from '../store';
import {
  afterPersonalLayout,
  createPersonalList,
  createPersonalPageFocus,
  createPersonalRowActions,
  createPersonalRowFocus,
  personalAccountScope,
  type PersonalRowRegister,
} from '../business-row';
import { createFollowingPageModel, type FollowItem } from '../pages/following/model';
import type { PersonalListSource } from '../pages/personal-list';

export type FollowingRegister = PersonalRowRegister;

type Action = 'open' | 'cancel';

/** TV following state owns remote-lane refs, return focus and mutation recovery. */
export function createFollowingPageState(props: { store: Store }) {
  const model = createFollowingPageModel(props);
  const focus = createPersonalPageFocus({
    scope: () => personalAccountScope(props.store.account()),
    present: () => props.store.activePage('following'),
    intent: props.store.focusGuard,
  });
  const list = createPersonalList({
    focus,
    items: model.items,
    id: (item) => item.series_id,
    snapshot: model.follow.snapshot,
  });
  const rows = createPersonalRowFocus(list.list);
  let refreshRef: ViewRef | undefined;
  let emptyRef: ViewRef | undefined;
  const restoreSource = (source: PersonalListSource, id: string, kind: Action) => {
    if (!focus.active() || !source.stamp.current()) return;
    const stamp = focus.stamp();
    list.restoreSource(source);
    rows.queue(stamp.live, () => {
      const destination = list.destination(source.ids, id);
      if (!destination) return { ref: model.items().length ? refreshRef : emptyRef };
      const item = model.items()[list.indexOf(destination)];
      const action = kind === 'open' && item?.drama ? 'open' : 'cancel';
      if (action === 'cancel' && model.blocked()) return;
      return { row: `${action}:${destination}`, align: 'nearest' };
    });
  };
  const openDetail = async (item: FollowItem) => {
    if (!focus.active() || !item.drama) return;
    props.store.noteFocusIntent();
    const source = await list.capture();
    if (!source?.stamp.live() || !source.ids.includes(item.series_id)) return;
    let returned = false;
    props.store.open(item.drama, () => {
      if (returned) return;
      returned = true;
      restoreSource(source, item.series_id, 'open');
    });
  };
  const cancel = async (item: FollowItem) => {
    if (!focus.active() || model.blocked()) return;
    props.store.noteFocusIntent();
    const source = await list.capture();
    if (!source?.stamp.live() || !source.ids.includes(item.series_id) || model.blocked()) return;
    try {
      await model.setFollowing(item.series_id, false);
      if (source.stamp.live() && !model.blocked() && list.indexOf(item.series_id) < 0) {
        restoreSource(source, item.series_id, 'cancel');
      }
    } catch {
      // The shared controller retains errors and the original uncertain target.
    }
  };
  effect(() => {
    void model.follow.snapshot();
    if (!model.blocked()) rows.wake();
  });
  effect(() => {
    if (focus.active()) cleanup(afterPersonalLayout(focus, () => list.restoreAnchor()));
    else rows.clear();
  });
  cleanup(() => {
    refreshRef = undefined;
    emptyRef = undefined;
  });
  return {
    ...model,
    active: focus.active,
    register: rows.register,
    rowRef: rows.first,
    list: list.attach,
    refreshRef: (ref: ViewRef) => {
      refreshRef = ref;
      rows.wake();
    },
    emptyRef: (ref: ViewRef) => {
      emptyRef = ref;
      rows.wake();
    },
    recoveryRef: () => emptyRef,
    noteFocusIntent: props.store.noteFocusIntent,
    refresh: () => {
      if (!focus.active()) return;
      props.store.noteFocusIntent();
      void model.refresh().catch(() => {});
    },
    discover: () => {
      if (!focus.active()) return;
      props.store.noteFocusIntent();
      props.store.navigate('discover');
      props.store.restoreFocus();
    },
    openDetail,
    cancel,
    capture: list.remember,
    onLayout: rows.wake,
  };
}

export type FollowingPageState = ReturnType<typeof createFollowingPageState>;

export function followRowActions(props: { item: FollowItem; register: FollowingRegister }) {
  return createPersonalRowActions<Action>({
    kinds: ['open', 'cancel'],
    id: () => props.item.series_id,
    available: (kind) => kind === 'cancel' || !!props.item.drama,
    register: props.register,
  });
}
