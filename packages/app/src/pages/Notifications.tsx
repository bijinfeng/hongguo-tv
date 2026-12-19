import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Skeleton,
} from 'nsh-longbridge';
import { Notice, SkeletonRegion, space } from '../../../ui/src/index';
import { effect, View, type ViewProps, type ViewRef } from 'nsh';
import { BellRing } from 'nsh-icon-lucide';
import { dramaTitle } from '../content-labels';

import type { Account, NotificationItem } from '../../../core-client/src/index';
import type { Store } from '../store';
import {
  type BusinessRowLayout,
  createPersonalList,
  createPersonalPageFocus,
  createPersonalRowActions,
  createPersonalRowFocus,
  personalAccountScope,
  type PersonalRowRegister,
} from '../business-row';
import type { PersonalListSource } from './personal-list';

export function notificationLabel(item: NotificationItem): string {
  return item.kind === 'reservation_online'
    ? t('notifications.item.label.reservationOnline')
    : t('notifications.item.label.followUpdate');
}

/** The title is the drama title; an absent title uses the localized fallback. */
export function notificationTitle(item: NotificationItem): string {
  return dramaTitle(item.title);
}

/** The detail line is derived from the structured kind and episode, never the backend message. */
export function notificationDetail(item: NotificationItem): string {
  if (item.kind === 'reservation_online') return t('notifications.item.detail.reservationOnline');
  return item.episode !== undefined
    ? t('notifications.item.detail.followUpdateEpisode', { episode: item.episode })
    : notificationLabel(item);
}

/** Whether the detail line already names the episode, so a second episode line would repeat it. */
export function notificationRepeatsEpisode(item: NotificationItem): boolean {
  return item.kind === 'follow_update' && item.episode !== undefined;
}

export type NotificationsRegister = PersonalRowRegister;

type Action = 'detail' | 'read';

/** The notifications controller owns reads and writes; this page only owns the reader's position. */
export function createNotificationsPageState(props: {
  store: Pick<Store, 'notifications' | 'activePage' | 'focusGuard' | 'noteFocusIntent' | 'open'> & {
    account: () => Account | undefined;
  };
}) {
  const notifications = props.store.notifications;
  const signedIn = () => props.store.account()?.logged_in === true;
  const items = () => notifications.snapshot()?.items ?? [];
  const focus = createPersonalPageFocus({
    scope: () => personalAccountScope(props.store.account()),
    present: () => props.store.activePage('notifications'),
    intent: props.store.focusGuard,
  });
  const list = createPersonalList({
    focus,
    items,
    id: (item) => item.id,
    snapshot: notifications.snapshot,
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
      const row = items()[list.indexOf(id)];
      if (!row) return;
      // Once the read action is gone, land on the row's detail or the re-read utility.
      if (!row.read) return { row: `read:${id}`, align: 'nearest' };
      if (row.drama) return { row: `detail:${id}`, align: 'nearest' };
      return { ref: refreshRef, align: 'nearest' };
    });
  };
  const refresh = () => {
    if (!focus.active()) return;
    props.store.noteFocusIntent();
    void notifications.refresh().catch(() => {});
  };
  const retry = () => {
    if (!focus.active()) return;
    if (notifications.mutation()?.state !== 'unknown') return refresh();
    props.store.noteFocusIntent();
    void notifications.retry();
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
    if (!focus.active() || item.read || notifications.busy()) return;
    props.store.noteFocusIntent();
    const source = await list.capture();
    if (!source?.stamp.live() || !source.ids.includes(item.id) || notifications.busy()) return;
    await notifications.markRead(item.id);
    // The controller may finish without publishing (cancelled read, lost reply, or owner change).
    if (source.stamp.live() && !notifications.stale() && items()[list.indexOf(item.id)]?.read) {
      restoreAction(item.id, source);
    }
  };
  const markAll = () => {
    if (!focus.active()) return;
    props.store.noteFocusIntent();
    void notifications.markAllRead();
  };
  effect(() => {
    void notifications.snapshot();
    rows.wake();
  });
  effect(() => {
    if (!focus.active()) rows.clear();
  });
  return {
    notifications,
    items,
    signedIn,
    active: focus.active,
    reading: (id: string) => notifications.mutation()?.id === id,
    mutationPending: () => notifications.mutation()?.state === 'pending',
    register: rows.register,
    actionRef: (id: string, kind: Action) => rows.first(`${kind}:${id}`),
    list: list.attach,
    refreshRef: (ref: ViewRef) => {
      refreshRef = ref;
      rows.wake();
    },
    refresh,
    retry,
    open,
    markRead,
    markAll,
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

/** First load uses the row geometry supplied by the page that owns the viewport. */
export function NotificationsSkeleton(props: {
  frame: BusinessRowLayout;
  cover: ViewProps['style'];
  paddingVertical?: number;
}) {
  return (
    <SkeletonRegion
      label={t('notifications.loading')}
      testID='notifications-pending'
      class='flex-col'
      style={{ gap: space('sm'), paddingVertical: props.paddingVertical }}
    >
      <Each of={[0, 1, 2]}>
        {() => (
          <View class={props.frame.class} style={props.frame.style} accessibilityElementsHidden>
            <Skeleton style={props.cover} />
            <View class='flex-1' style={{ gap: space('xs') }}>
              <Skeleton style={{ width: '45%', height: 16 }} />
              <Skeleton style={{ width: '30%', height: 12 }} />
            </View>
          </View>
        )}
      </Each>
    </SkeletonRegion>
  );
}

/** A failed read keeps its rows; the action re-reads, or settles an unknown write. */
export function NotificationsFailure(props: { page: NotificationsPageState }) {
  return (
    <Notice
      testID='notifications-error'
      error
      message={props.page.notifications.error()}
      retry={props.page.retry}
    />
  );
}

/** Rows from the last successful read stay on screen and say so. */
export function NotificationsStale(props: { page: NotificationsPageState }) {
  return <Notice message={t('notifications.stale')} retry={props.page.refresh} />;
}

/** Signed in with nothing to report. `description` is each layout's own sentence. */
export function NotificationsEmpty(props: { description: string }) {
  return (
    <View class='rounded-xl bg-surface-subtle'>
      <Empty testID='notifications-empty'>
        <EmptyHeader>
          <EmptyMedia variant='icon'>
            <Icon icon={BellRing} />
          </EmptyMedia>
          <EmptyTitle>{t('notifications.empty.title')}</EmptyTitle>
          <EmptyDescription>{props.description}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    </View>
  );
}

/** Reads every unread row at once; offered only while at least one is unread. */
export function NotificationsMarkAll(props: { page: NotificationsPageState; class?: string }) {
  const page = props.page;
  return (
    <If when={page.signedIn() && page.items().some((item) => !item.read)}>
      <Button
        variant='ghost'
        class={props.class}
        testID='notifications-mark-all'
        loading={page.notifications.mutation()?.all === true}
        disabled={page.notifications.busy() || !page.active()}
        onPress={page.markAll}
        accessibilityLabel={t('notifications.markAllRead')}
      >
        {t('notifications.markAllRead')}
      </Button>
    </If>
  );
}
