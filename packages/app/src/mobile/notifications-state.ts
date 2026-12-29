import { cleanup, effect, type ViewRef } from 'nsh';

import type { Account } from '../../../core-client/src/index';
import type { Store } from '../store';
import {
  createPersonalList,
  createPersonalPageFocus,
  createPersonalRowActions,
  createPersonalRowFocus,
  personalAccountScope,
  type PersonalRowRegister,
} from '../business-row';
import type { PersonalListSource } from '../pages/personal-list';
import { createNotificationsPageModel, type NotificationItem } from '../pages/notifications/model';

export type NotificationsRegister = PersonalRowRegister;
type Action = 'detail' | 'read';

/** Desktop notifications state owns list refs, source return and row action recovery. */
export function createNotificationsPageState(props: {
  store: Pick<Store, 'notifications' | 'activePage' | 'focusGuard' | 'noteFocusIntent' | 'open'> & {
    account: () => Account | undefined;
  };
}) {
  const model = createNotificationsPageModel(props);
  const focus = createPersonalPageFocus({
    scope: () => personalAccountScope(props.store.account()),
    present: () => props.store.activePage('notifications'),
    intent: props.store.focusGuard,
  });
  const list = createPersonalList({
    focus,
    items: model.items,
    id: (item) => item.id,
    snapshot: model.notifications.snapshot,
  });
  const rows = createPersonalRowFocus(list.list);
  let refreshRef: ViewRef | undefined;
  const restoreAction = (id: string, source: PersonalListSource) => {
    if (!focus.active() || !source.stamp.current()) return;
    const index = list.indexOf(id);
    if (index < 0) return;
    const stamp = focus.stamp();
    if (!list.restoreSource(source)) list.list()?.scrollToIndex({ index, animated: false });
    rows.queue(stamp.live, () => {
      const row = model.items()[list.indexOf(id)];
      if (!row) return;
      if (!row.read) return { row: `read:${id}`, align: 'nearest' };
      if (row.drama) return { row: `detail:${id}`, align: 'nearest' };
      return { ref: refreshRef, align: 'nearest' };
    });
  };
  const open = async (item: NotificationItem) => {
    if (!focus.active() || !item.drama) return;
    props.store.noteFocusIntent();
    const source = await list.capture();
    if (!source?.stamp.live() || !source.ids.includes(item.id)) return;
    let returned = false;
    props.store.open(item.drama, () => {
      if (returned) return;
      returned = true;
      restoreAction(item.id, source);
    });
  };
  const markRead = async (item: NotificationItem) => {
    if (!focus.active() || item.read || model.notifications.busy()) return;
    props.store.noteFocusIntent();
    const source = await list.capture();
    if (!source?.stamp.live() || !source.ids.includes(item.id) || model.notifications.busy()) {
      return;
    }
    await model.markRead(item.id);
    if (
      source.stamp.live() && !model.notifications.stale()
      && model.items()[list.indexOf(item.id)]?.read
    ) {
      restoreAction(item.id, source);
    }
  };
  effect(() => {
    void model.notifications.snapshot();
    rows.wake();
  });
  effect(() => {
    if (!focus.active()) rows.clear();
  });
  cleanup(() => {
    refreshRef = undefined;
  });
  return {
    ...model,
    active: focus.active,
    register: rows.register,
    actionRef: (id: string, kind: Action) => rows.first(`${kind}:${id}`),
    list: list.attach,
    refreshRef: (ref: ViewRef) => {
      refreshRef = ref;
      rows.wake();
    },
    refresh: () => {
      if (!focus.active()) return;
      props.store.noteFocusIntent();
      void model.refresh().catch(() => {});
    },
    retry: () => {
      if (!focus.active()) return;
      props.store.noteFocusIntent();
      if (model.notifications.mutation()?.state !== 'unknown') {
        void model.refresh().catch(() => {});
      } else void model.retry();
    },
    markAll: () => {
      if (!focus.active()) return;
      props.store.noteFocusIntent();
      void model.markAll();
    },
    open,
    markRead,
    onLayout: rows.wake,
  };
}

export type NotificationsPageState = ReturnType<typeof createNotificationsPageState>;

export function notificationRowActions(props: {
  item: NotificationItem;
  register: NotificationsRegister;
}) {
  return createPersonalRowActions<Action>({
    kinds: ['detail', 'read'],
    id: () => props.item.id,
    available: (kind) => (kind === 'detail' ? !!props.item.drama : !props.item.read),
    register: props.register,
  });
}
