import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import {
  Badge,
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Skeleton,
} from 'nsh-ui';
import {
  ContentArrival,
  Cover,
  Notice,
  SkeletonRegion,
  space,
  tvFocusClass,
  UiText,
} from '../../../ui/src/tv';
import { cleanup, effect, fontScale, List, View, type ViewProps, type ViewRef } from 'nsh';
import { BellRing, RefreshCw } from 'nsh-icon-lucide';
import { SignedOut } from '../SignedOut';
import { SignedOutLogin } from './SignedOut';
import { PageFrame } from './PageFrame';
import { useTvPresentation } from './presentation';
import { businessCover } from '../business-row';
import {
  notificationDetail,
  notificationRepeatsEpisode,
  notificationTitle,
} from '../pages/notifications/model';
import {
  createNotificationsPageState,
  notificationRowActions,
  type NotificationsPageState,
  type NotificationsRegister,
} from './notifications-state';

import type { NotificationItem } from '../../../core-client/src/index';
import type { Store } from '../store';

function NotificationsSkeleton(props: {
  frame: { class?: string; style?: ViewProps['style'] };
  cover: ViewProps['style'];
}) {
  return (
    <SkeletonRegion
      label={t('notifications.loading')}
      testID='notifications-pending'
      class='flex-col'
      style={{ gap: space('sm'), paddingVertical: space('xs') }}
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

function NotificationsFailure(props: { page: NotificationsPageState }) {
  return (
    <Notice
      testID='notifications-error'
      error
      message={props.page.notifications.error()}
      retry={props.page.retry}
    />
  );
}

function NotificationsStale(props: { page: NotificationsPageState }) {
  return <Notice message={t('notifications.stale')} retry={props.page.refresh} />;
}

function NotificationsEmpty(props: { description: string }) {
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

function NotificationsMarkAll(props: { page: NotificationsPageState; class?: string }) {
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

const rowFrame = (unread = false) => ({
  class: `flex-row min-w-0 items-center rounded-xl ${
    unread ? 'bg-surface-strong' : 'bg-surface-subtle'
  }`,
  style: { gap: space('xs'), paddingHorizontal: space('sm'), paddingVertical: space('sm') },
});

/**
 * TV notifications composition. The list is its own scroll lane, and a remote lands on the first
 * row's own action rather than on the refresh utility.
 */
export function Notifications(props: { store: Store }) {
  const page = createNotificationsPageState(props);
  const presentation = useTvPresentation();
  let releasePrimary: (() => void) | undefined;
  const setPrimary = (ref: ViewRef) => {
    releasePrimary?.();
    releasePrimary = presentation.primaryRef('notifications', ref);
  };
  cleanup(() => releasePrimary?.());
  let refresh: ViewRef | undefined;
  const claimEntry = () => {
    if (!page.active()) return;
    if (!page.signedIn()) {
      presentation.primaryReady('notifications');
      return;
    }
    const first = page.items()[0];
    const primary = first && (!first.read || first.drama)
      ? page.actionRef(first.id, first.read ? 'detail' : 'read')
      : refresh;
    if (!primary) return;
    setPrimary(primary);
    if (!page.notifications.loading()) presentation.primaryReady('notifications');
  };
  const register: NotificationsRegister = (key, ref, previous) => {
    page.register(key, ref, previous);
    if (ref) claimEntry();
  };
  effect(claimEntry);
  return (
    <PageFrame testID='notifications-page'>
      <View class='flex-row flex-wrap items-center justify-between' style={{ gap: space('xs') }}>
        <View class='flex-row flex-wrap items-center' style={{ gap: space('xs') }}>
          <UiText role='page'>{t('notifications.title')}</UiText>
          <If
            when={page.signedIn()
              && page.notifications.unreadCount() !== undefined
              && page.notifications.unreadCount()! > 0}
          >
            <Badge testID='notifications-badge' variant={'default'}>
              {t('notifications.unreadCount', {
                count: page.notifications.unreadCount() ?? 0,
              })}
            </Badge>
          </If>
        </View>
        {/* Signed out there is nothing to re-read, and a permanently disabled button beside the
            page's one real action only competes with it. */}
        <If when={page.signedIn()}>
          <View class='flex-row flex-wrap items-center' style={{ gap: space('xs') }}>
            <Button
              variant='outline'
              class={tvFocusClass('action')}
              testID='notifications-refresh'
              loading={page.notifications.loading()}
              disabled={!page.active() || page.mutationPending()}
              ref={(ref) => {
                refresh = ref;
                page.refreshRef(ref);
                claimEntry();
              }}
              onPress={page.refresh}
              accessibilityLabel={t('library.action.refresh')}
            >
              <Icon icon={RefreshCw} />
              {t('library.action.refresh')}
            </Button>
          </View>
        </If>
      </View>
      <If when={!page.signedIn()}>
        <View class='rounded-xl bg-surface-subtle'>
          <SignedOut
            action={
              <SignedOutLogin
                store={props.store}
                subject='notifications'
                active={page.active()}
                entryRef={(ref) => setPrimary(ref)}
              />
            }
            testID='notifications-signed-out'
            subject='notifications'
            benefit={t('notifications.benefit.tvSignedOut')}
          />
        </View>
      </If>
      <If when={page.signedIn() && page.notifications.error()}>
        <NotificationsFailure page={page} />
      </If>
      <If when={page.signedIn() && page.notifications.loading() && !page.notifications.snapshot()}>
        <NotificationsSkeleton frame={rowFrame()} cover={businessCover.thumbnail} />
      </If>
      <If when={page.signedIn() && page.notifications.stale() && !page.notifications.error()}>
        <NotificationsStale page={page} />
      </If>
      <If
        when={page.signedIn()
          && page.notifications.snapshot()
          && !page.items().length
          && !page.notifications.loading()}
      >
        <NotificationsEmpty description={t('notifications.description.tv')} />
      </If>
      <If when={page.signedIn() && page.notifications.snapshot()}>
        <NotificationsMarkAll page={page} class={`self-start ${tvFocusClass('action')}`} />
        <ContentArrival class='flex-1'>
          <List
            ref={page.list}
            testID='notifications-list'
            viewport='own'
            each={page.items()}
            keyExtractor={(item: NotificationItem) => item.id}
            estimatedItemSize={84 * fontScale()}
            class='flex-1'
            contentStyle={{
              paddingVertical: space('xs'),
              paddingHorizontal: space('xs'),
              gap: space('sm'),
            }}
            onLayout={page.onLayout}
          >
            {(item) => <TvNotificationRow item={item()} page={page} register={register} />}
          </List>
        </ContentArrival>
      </If>
    </PageFrame>
  );
}

/** The remote-sized row: both actions sit at the end, each with a focus ring of its own. */
function TvNotificationRow(props: {
  item: NotificationItem;
  page: NotificationsPageState;
  register: NotificationsRegister;
}) {
  const register = notificationRowActions(props);
  const unread = () => !props.item.read;
  const detailTone = () => (unread() ? 'default' : 'muted');
  return (
    <View
      class={rowFrame(unread()).class}
      style={rowFrame().style}
      testID={`notification-${props.item.id}`}
    >
      <View class='shrink-0' style={businessCover.thumbnail}>
        <Cover
          src={props.item.drama?.cover_fallback || props.item.drama?.cover}
          title={notificationTitle(props.item)}
          variant='poster'
          class='w-full h-full'
        />
      </View>
      <View class='flex-1 min-w-0 flex-row items-center' style={{ gap: space('xs') }}>
        <View class='flex-1 min-w-0' style={{ gap: space('xxs') }}>
          <View class='flex-row items-center' style={{ gap: space('xxs') }}>
            <View class='min-w-0 shrink'>
              <UiText role='content-title' lines={2}>
                {notificationTitle(props.item)}
              </UiText>
            </View>
            <If when={unread()}>
              <Badge variant='default'>{t('notifications.unread')}</Badge>
            </If>
          </View>
          <UiText role='meta' tone={detailTone()}>
            {notificationDetail(props.item)}
          </UiText>
          <If when={props.item.episode !== undefined && !notificationRepeatsEpisode(props.item)}>
            <UiText role='meta' tone={detailTone()}>
              {t('notifications.episode', { episode: props.item.episode! })}
            </UiText>
          </If>
        </View>
        <View class='shrink-0' style={{ gap: space('xs') }}>
          <If when={!!props.item.drama}>
            <Button
              variant='outline'
              class={tvFocusClass('action')}
              testID={`notification-detail-${props.item.id}`}
              ref={(ref) => register('detail', ref)}
              onPress={() => void props.page.open(props.item)}
              accessibilityLabel={t('library.action.viewDetailsLabel', {
                title: notificationTitle(props.item),
              })}
            >
              {t('library.action.viewDetails')}
            </Button>
          </If>
          <If when={unread()}>
            <Button
              variant='ghost'
              class={tvFocusClass('action')}
              testID={`notification-read-${props.item.id}`}
              ref={(ref) => register('read', ref)}
              loading={props.page.reading(props.item.id)}
              disabled={props.page.reading(props.item.id)}
              onPress={() => void props.page.markRead(props.item)}
              accessibilityLabel={t('notifications.action.markReadLabel', {
                title: notificationTitle(props.item),
              })}
            >
              {t('notifications.action.markRead')}
            </Button>
          </If>
        </View>
      </View>
    </View>
  );
}
