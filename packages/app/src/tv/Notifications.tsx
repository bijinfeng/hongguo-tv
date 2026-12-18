import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Badge, Button } from 'nsh-longbridge';
import { ContentArrival, Cover, UiText, space, tvFocusClass } from '@hongguo/ui';
import { List, View, effect, fontScale, type ViewRef } from 'nsh';
import { RefreshCw } from 'nsh-icon-lucide';
import { SignedOut, SignedOutLogin } from '../SignedOut';
import { PageFrame } from './PageFrame';
import { businessCover } from '../business-row';
import {
  NotificationsEmpty,
  NotificationsFailure,
  NotificationsMarkAll,
  NotificationsSkeleton,
  NotificationsStale,
  createNotificationsPageState,
  notificationDetail,
  notificationRepeatsEpisode,
  notificationRowActions,
  notificationTitle,
  type NotificationsPageState,
  type NotificationsRegister,
} from '../pages/Notifications';

import type { NotificationItem } from '@hongguo/core-client';
import type { Store } from '../store';

const rowFrame = (unread = false) => ({
  class: `flex-row min-w-0 items-center rounded-xl ${unread ? 'bg-surface-strong' : 'bg-surface-subtle'}`,
  style: { gap: space('xs'), paddingHorizontal: space('sm'), paddingVertical: space('sm') },
});

/**
 * TV notifications composition. The list is its own scroll lane, and a remote lands on the first
 * row's own action rather than on the refresh utility.
 */
export function Notifications(props: { store: Store }) {
  const page = createNotificationsPageState(props);
  let refresh: ViewRef | undefined;
  const claimEntry = () => {
    if (!page.active()) return;
    if (!page.signedIn()) {
      props.store.primaryReady('notifications');
      return;
    }
    const first = page.items()[0];
    const primary =
      first && (!first.read || first.drama)
        ? page.actionRef(first.id, first.read ? 'detail' : 'read')
        : refresh;
    if (!primary) return;
    props.store.primaryRef('notifications', primary);
    if (!page.notifications.loading()) props.store.primaryReady('notifications');
  };
  const register: NotificationsRegister = (key, ref, previous) => {
    page.register(key, ref, previous);
    if (ref) claimEntry();
  };
  effect(claimEntry);
  return (
    <PageFrame testID="notifications-page" gap={space('xs')}>
      <View class="flex-row flex-wrap items-center justify-between" style={{ gap: space('xs') }}>
        <View class="flex-row flex-wrap items-center" style={{ gap: space('xs') }}>
          <UiText role="page">{t('notifications.title')}</UiText>
          <If
            when={
              page.signedIn() &&
              page.notifications.unreadCount() !== undefined &&
              page.notifications.unreadCount()! > 0
            }
          >
            <Badge testID="notifications-badge" variant={'default'}>
              {t('notifications.unreadCount', {
                count: page.notifications.unreadCount() ?? 0,
              })}
            </Badge>
          </If>
        </View>
        {/* Signed out there is nothing to re-read, and a permanently disabled button beside the
            page's one real action only competes with it. */}
        <If when={page.signedIn()}>
          <View class="flex-row flex-wrap items-center" style={{ gap: space('xs') }}>
            <Button
              variant="outline"
              class={tvFocusClass('action')}
              testID="notifications-refresh"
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
        <View class="rounded-xl bg-surface-subtle">
          <SignedOut
            action={
              <SignedOutLogin
                store={props.store}
                subject="notifications"
                active={page.active()}
                entryRef={(ref) => props.store.primaryRef('notifications', ref)}
              />
            }
            testID="notifications-signed-out"
            subject="notifications"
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
        when={
          page.signedIn() &&
          page.notifications.snapshot() &&
          !page.items().length &&
          !page.notifications.loading()
        }
      >
        <NotificationsEmpty description={t('notifications.description.tv')} />
      </If>
      <If when={page.signedIn() && page.notifications.snapshot()}>
        <NotificationsMarkAll page={page} class={`self-start ${tvFocusClass('action')}`} />
        <ContentArrival class="flex-1">
          <List
            ref={page.list}
            testID="notifications-list"
            viewport="own"
            each={page.items()}
            keyExtractor={(item: NotificationItem) => item.id}
            estimatedItemSize={84 * fontScale()}
            class="flex-1"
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
      <View class="shrink-0" style={businessCover.thumbnail}>
        <Cover
          src={props.item.drama?.cover_fallback || props.item.drama?.cover}
          title={notificationTitle(props.item)}
          variant="poster"
          class="w-full h-full"
        />
      </View>
      <View class="flex-1 min-w-0 flex-row items-center" style={{ gap: space('xs') }}>
        <View class="flex-1 min-w-0" style={{ gap: space('xxs') }}>
          <View class="flex-row items-center" style={{ gap: space('xxs') }}>
            <View class="min-w-0 shrink">
              <UiText role="content-title" lines={2}>
                {notificationTitle(props.item)}
              </UiText>
            </View>
            <If when={unread()}>
              <Badge variant="default">{t('notifications.unread')}</Badge>
            </If>
          </View>
          <UiText role="meta" tone={detailTone()}>
            {notificationDetail(props.item)}
          </UiText>
          <If when={props.item.episode !== undefined && !notificationRepeatsEpisode(props.item)}>
            <UiText role="meta" tone={detailTone()}>
              {t('notifications.episode', { episode: props.item.episode! })}
            </UiText>
          </If>
        </View>
        <View class="shrink-0" style={{ gap: space('xs') }}>
          <If when={!!props.item.drama}>
            <Button
              variant="outline"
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
              variant="ghost"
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
