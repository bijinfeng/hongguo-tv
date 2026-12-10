import { Icon } from 'nsh-icon';
import {
  Badge,
  Button,
  ContentArrival,
  Cover,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Notice,
  Skeleton,
  SkeletonRegion,
  UiText,
  radius,
  space,
  tvFocusClass,
} from '@hongguo/ui';
import {
  List,
  View,
  cleanup,
  effect,
  fontScale,
  lifecycle,
  signal,
  type JSX,
  type ListRef,
  type ViewRef,
} from 'nsh';
import { PageScroll } from '../shell/PageScroll';
import { rowCoverSize, rowGap } from '../business-row';
import { SignedOut } from '../SignedOut';
import { BellRing, ChevronRight, RefreshCw } from 'nsh-icon-lucide';

import type { NotificationItem } from '@hongguo/core-client';
import type { Store } from '../store';

export function notificationLabel(item: NotificationItem): string {
  return item.kind === 'reservation_online' ? '预约已上线' : '追更有更新';
}

/**
 * The row's title already names what happened, so the detail line carries only the backend's own
 * message. Repeating the kind ("追更有更新 · 有新的更新。") restated the title with no new fact.
 */
export function notificationDetail(item: NotificationItem): string {
  const message = (item.message ?? '').trim();
  return message || notificationLabel(item);
}

export function Notifications(props: { store: Store }) {
  const desktop = props.store.target === 'desktop';
  const emptyDescription = desktop
    ? '追更有更新或预约的剧上线时，会在这里提醒你。'
    : '追更的剧有新集时，会在这里提醒你一次。';
  const notifications = props.store.notifications;
  const signedIn = () => props.store.account()?.logged_in === true;
  const active = () => props.store.activePage('notifications') && lifecycle() === 'active';
  const scope = () => {
    const account = props.store.account();
    return account?.logged_in && account.owner_id && account.owner_epoch
      ? JSON.stringify([account.owner_id, account.owner_epoch])
      : '';
  };
  const items = () => notifications.snapshot()?.items ?? [];
  let list: ListRef | undefined;
  let refreshRef: ViewRef | undefined;
  let frame = 0;
  let generation = 0;
  let scopeKey = scope();
  let restorePlan:
    | { id: string; scope: string; generation: number; owns: () => boolean }
    | undefined;
  const actions = new Map<string, { detail?: ViewRef; read?: ViewRef }>();
  let disposed = false;
  const scheduleRestore = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(async () => {
      const plan = restorePlan;
      if (
        !plan ||
        disposed ||
        !active() ||
        plan.scope !== scope() ||
        plan.generation !== generation ||
        !plan.owns()
      ) {
        if (plan && (!plan.owns() || plan.scope !== scope() || plan.generation !== generation))
          restorePlan = undefined;
        return;
      }
      const index = items().findIndex((item) => item.id === plan.id);
      if (index < 0) {
        restorePlan = undefined;
        return;
      }
      list?.scrollToIndex({ index, animated: false });
      const action = actions.get(plan.id);
      const row = items().find((item) => item.id === plan.id);
      const ref = (row?.read ? action?.detail : action?.read) ?? action?.detail ?? refreshRef;
      if (!ref) return;
      if (
        restorePlan !== plan ||
        !plan.owns() ||
        plan.scope !== scope() ||
        plan.generation !== generation
      )
        return;
      restorePlan = undefined;
      ref.reveal({ vertical: 'nearest', horizontal: 'nearest', animated: false });
      ref.focus();
    });
  };
  effect(() => {
    const nextScope = scope();
    const isActive = active();
    if (nextScope !== scopeKey) {
      scopeKey = nextScope;
      generation++;
      restorePlan = undefined;
      cancelAnimationFrame(frame);
    }
    if (isActive && restorePlan) scheduleRestore();
  });
  effect(() => {
    if (!active() || props.store.target !== 'tv') return;
    props.store.primaryReady('notifications');
  });
  cleanup(() => {
    disposed = true;
    cancelAnimationFrame(frame);
    list = undefined;
    actions.clear();
  });
  const restoreAction = (id: string, plan: ReturnType<typeof focusPlan>) => {
    if (disposed || !plan.owns() || plan.scope !== scope() || plan.generation !== generation)
      return;
    restorePlan = { id, ...plan };
    if (active()) scheduleRestore();
  };
  function focusPlan() {
    return { scope: scope(), generation, owns: props.store.focusGuard() };
  }
  const refresh = () => {
    if (!disposed && active()) {
      props.store.noteFocusIntent();
      void notifications.refresh().catch(() => {});
    }
  };
  const open = (item: NotificationItem) => {
    if (!active() || !item.drama) return;
    props.store.noteFocusIntent();
    const plan = focusPlan();
    props.store.open(item.drama, () => restoreAction(item.id, plan));
  };
  const markRead = async (item: NotificationItem) => {
    if (!active() || item.read) return;
    props.store.noteFocusIntent();
    const plan = focusPlan();
    await notifications.markRead(item.id);
    restoreAction(item.id, plan);
  };
  const registerAction = (
    id: string,
    kind: 'detail' | 'read',
    ref?: ViewRef,
    previous?: ViewRef,
  ) => {
    const action = actions.get(id) ?? {};
    if (ref) action[kind] = ref;
    else if (previous && action[kind] === previous) delete action[kind];
    if (!action.detail && !action.read) actions.delete(id);
    else actions.set(id, action);
    if (restorePlan?.id === id) scheduleRestore();
    if (!desktop && signedIn() && items()[0]?.id === id) {
      const primary = action.read ?? action.detail;
      if (primary) props.store.primaryRef('notifications', primary);
    }
  };
  const markAllAction = () => (
    <If when={signedIn() && items().some((item) => !item.read)}>
      <Button
        variant="ghost"
        class={desktop ? undefined : `self-start ${tvFocusClass('action')}`}
        testID="notifications-mark-all"
        loading={notifications.mutation()?.all === true}
        disabled={notifications.busy() || !active()}
        onPress={() => void notifications.markAllRead()}
        accessibilityLabel="全部标为已读"
      >
        {'全部标为已读'}
      </Button>
    </If>
  );
  return (
    <PageScroll
      target={props.store.target}
      testID="notifications-page"
      top={24}
      gap={props.store.target === 'tv' ? space('xs') : space('md')}
    >
      <View
        class="flex-row flex-wrap items-center justify-between"
        style={{ gap: props.store.target === 'tv' ? space('xs') : space('md') }}
      >
        <View
          class="flex-row flex-wrap items-center"
          style={{ gap: desktop ? space('sm') : space('xs') }}
        >
          <UiText role="page">更新提醒</UiText>
          <If
            when={
              signedIn() &&
              notifications.unreadCount() !== undefined &&
              notifications.unreadCount()! > 0
            }
          >
            <Badge
              testID="notifications-badge"
              variant={'default'}
            >{`${notifications.unreadCount()} 条未读`}</Badge>
          </If>
        </View>
        {/* Signed out there is nothing to re-read, and a permanently disabled button beside the
            page's one real action only competes with it. */}
        <If when={signedIn()}>
          <View class="flex-row flex-wrap items-center" style={{ gap: space('xs') }}>
            {desktop ? markAllAction() : undefined}
            <Button
              variant="outline"
              class={desktop ? undefined : tvFocusClass('action')}

              testID="notifications-refresh"
              loading={notifications.loading()}
              disabled={!active() || notifications.mutation()?.state === 'pending'}
              ref={(ref) => {
                refreshRef = ref;
                // Empty, re-reading is the only thing left, so refresh keeps the target. With rows,
                // the first row's action claims it as it registers.
                if (props.store.target === 'tv' && !items().length)
                  props.store.primaryRef('notifications', ref);
              }}
              onPress={refresh}
              accessibilityLabel="刷新"
            >
              <Icon icon={RefreshCw} />
              {'刷新'}
            </Button>
          </View>
        </If>
      </View>
      <If when={!signedIn()}>
        <View class="rounded-xl bg-muted/30">
          <SignedOut
            store={props.store}
            testID="notifications-signed-out"
            subject="notifications"
            benefit={desktop ? emptyDescription : '追更的剧有新集时，会在 App 内提醒你一次。'}
          />
        </View>
      </If>
      <If when={signedIn() && notifications.error()}>
        <Notice
          testID="notifications-error"
          error
          message={notifications.error()}
          retry={() => {
            if (notifications.mutation()?.state === 'unknown') void notifications.retry();
            else refresh();
          }}
        />
      </If>
      <If when={signedIn() && notifications.loading() && !notifications.snapshot()}>
        <SkeletonRegion
          label="正在读取更新提醒"
          testID="notifications-pending"
          class="flex-col"
          style={{ gap: space('sm'), paddingVertical: desktop ? space('xs') : undefined }}
        >
          <Each of={[0, 1, 2]}>
            {() => (
              <NotificationRowFrame desktop={desktop} skeleton>
                <Skeleton
                  style={{
                    ...rowCoverSize('compact', !desktop),
                    borderRadius: desktop ? radius('xl') : undefined,
                  }}
                />
                <View class="flex-1" style={{ gap: space('xs') }}>
                  <Skeleton style={{ width: '45%', height: 16 }} />
                  <Skeleton style={{ width: '30%', height: 12 }} />
                </View>
              </NotificationRowFrame>
            )}
          </Each>
        </SkeletonRegion>
      </If>
      <If when={signedIn() && notifications.stale() && !notifications.error()}>
        <Notice message="显示上次读取的更新提醒。" retry={refresh} />
      </If>
      <If
        when={signedIn() && notifications.snapshot() && !items().length && !notifications.loading()}
      >
        <View class="rounded-xl bg-muted/30">
          <Empty testID="notifications-empty">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Icon icon={BellRing} />
              </EmptyMedia>
              <EmptyTitle>还没有更新提醒</EmptyTitle>
              <EmptyDescription>{emptyDescription}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </View>
      </If>
      <If when={signedIn() && notifications.snapshot()}>
        {desktop ? undefined : markAllAction()}
        <ContentArrival class="flex-1">
          <List
            ref={(ref) => {
              list = ref;
            }}
            testID="notifications-list"
            viewport={props.store.target === 'tv' ? 'own' : 'parent'}
            each={items()}
            keyExtractor={(item: NotificationItem) => item.id}
            estimatedItemSize={
              desktop ? rowCoverSize('compact', false).height + 2 * space('sm') : 84 * fontScale()
            }
            class={props.store.target === 'tv' ? 'flex-1' : 'w-full'}
            contentStyle={{
              paddingVertical: space('xs'),
              paddingHorizontal: desktop ? undefined : space('xs'),
              gap: space('sm'),
            }}
            onLayout={scheduleRestore}
          >
            {(item) => (
              <NotificationRow
                item={item()}
                desktop={desktop}
                pending={notifications.mutation()?.id === item().id}
                open={() => open(item())}
                markRead={() => void markRead(item())}
                register={registerAction}
              />
            )}
          </List>
        </ContentArrival>
      </If>
    </PageScroll>
  );
}

function NotificationRowFrame(props: {
  desktop: boolean;
  unread?: boolean;
  skeleton?: boolean;
  testID?: string;
  children: JSX.Element;
}) {
  return (
    <View
      testID={props.testID}
      accessibilityElementsHidden={props.skeleton}
      class={`flex-row min-w-0 items-center rounded-xl ${props.unread ? 'bg-muted/60' : 'bg-muted/30'}`}
      style={{
        gap: props.desktop ? space('md') : rowGap('compact', true),
        paddingHorizontal: space(props.desktop ? 'md' : 'sm'),
        paddingVertical: space('sm'),
      }}
    >
      {props.children}
    </View>
  );
}

function NotificationRow(props: {
  item: NotificationItem;
  desktop: boolean;
  pending: boolean;
  open: () => void;
  markRead: () => void;
  register: (id: string, kind: 'detail' | 'read', ref?: ViewRef, previous?: ViewRef) => void;
}) {
  const item = () => props.item;
  const unread = () => !item().read;
  const episodeInMessage = () =>
    item().episode !== undefined &&
    notificationDetail(item()).replace(/\s+/g, '') === `更新至第${item().episode}集`;
  const detailRef = signal<ViewRef | undefined>(undefined);
  const readRef = signal<ViewRef | undefined>(undefined);
  effect(() => {
    const id = item().id;
    const detail = item().drama ? detailRef() : undefined;
    const read = unread() ? readRef() : undefined;
    if (detail) props.register(id, 'detail', detail);
    if (read) props.register(id, 'read', read);
    cleanup(() => {
      if (detail) props.register(id, 'detail', undefined, detail);
      if (read) props.register(id, 'read', undefined, read);
    });
  });
  return (
    <NotificationRowFrame
      desktop={props.desktop}
      unread={unread()}
      testID={`notification-${item().id}`}
    >
      <View class="shrink-0" style={rowCoverSize('compact', !props.desktop)}>
        <Cover
          src={item().drama?.cover_fallback || item().drama?.cover}
          title={item().title}
          variant="poster"
          class="w-full h-full"
          compactPlaceholder={props.desktop}
        />
      </View>
      <View
        class={
          props.desktop
            ? 'flex-1 min-w-0 flex-row flex-wrap items-center'
            : 'flex-1 min-w-0 flex-row items-center'
        }
        style={{ gap: space('xs') }}
      >
        <View
          class={props.desktop ? 'min-w-0 grow shrink basis-48' : 'flex-1 min-w-0'}
          style={{ gap: space('xxs') }}
        >
          <View
            class="flex-row items-center"
            style={{ gap: props.desktop ? space('xs') : space('xxs') }}
          >
            <View class="min-w-0 shrink">
              <UiText role="content-title" lines={2}>
                {item().title}
              </UiText>
            </View>
            <If when={unread()}>
              <Badge variant="default">{'未读'}</Badge>
            </If>
          </View>
          <UiText role="meta" tone="muted">
            {props.desktop && episodeInMessage()
              ? `更新至第 ${item().episode} 集`
              : notificationDetail(item())}
          </UiText>
          <If when={item().episode !== undefined && !(props.desktop && episodeInMessage())}>
            <UiText role="meta" tone="muted">{`第 ${item().episode} 集`}</UiText>
          </If>
        </View>
        <View
          class={props.desktop ? 'flex-row flex-wrap max-w-full items-center' : 'shrink-0'}
          style={{ gap: space('xs') }}
        >
          <If when={!!item().drama}>
            <Button
              variant={props.desktop ? 'ghost' : 'outline'}
              class={props.desktop ? undefined : tvFocusClass('action')}

              size={props.desktop ? 'sm' : undefined}
              testID={`notification-detail-${item().id}`}
              ref={(ref) => detailRef.set(ref)}
              onPress={props.open}
              accessibilityLabel={`查看${item().title}详情`}
            >
              {'查看详情'}
              <If when={props.desktop}>
                <Icon icon={ChevronRight} />
              </If>
            </Button>
          </If>
          <If when={unread()}>
            <Button
              variant={props.desktop ? 'outline' : 'ghost'}
              size={props.desktop ? 'sm' : undefined}
              class={props.desktop ? undefined : tvFocusClass('action')}
              testID={`notification-read-${item().id}`}
              ref={(ref) => readRef.set(ref)}
              loading={props.pending}
              disabled={props.pending}
              onPress={props.markRead}
              accessibilityLabel={`将${item().title}标为已读`}
            >
              {'标为已读'}
            </Button>
          </If>
        </View>
      </View>
    </NotificationRowFrame>
  );
}
