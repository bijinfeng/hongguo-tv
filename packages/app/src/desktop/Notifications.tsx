import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Badge, Button } from 'nsh-longbridge';
import { ContentArrival, Cover, UiText, radius, space } from '@hongguo/ui';
import { List, View } from 'nsh';
import { ChevronRight, RefreshCw } from 'nsh-icon-lucide';
import { SignedOut } from '../SignedOut';
import { PageScroll } from './PageScroll';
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
  style: { gap: space('md'), paddingHorizontal: space('md'), paddingVertical: space('sm') },
});

/**
 * Desktop notifications composition: the page scrolls, so the heading, the mark-all action and
 * the rows travel together.
 */
export function Notifications(props: { store: Store }) {
  const page = createNotificationsPageState(props);
  return (
    <PageScroll testID="notifications-page" top={24} gap={space('md')}>
      <View class="flex-row flex-wrap items-center justify-between" style={{ gap: space('md') }}>
        <View class="flex-row flex-wrap items-center" style={{ gap: space('sm') }}>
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
            <NotificationsMarkAll page={page} />
            <Button
              variant="outline"
              testID="notifications-refresh"
              loading={page.notifications.loading()}
              disabled={!page.active() || page.mutationPending()}
              ref={page.refreshRef}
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
            testID="notifications-signed-out"
            subject="notifications"
            benefit={t('notifications.description.desktop')}
          />
        </View>
      </If>
      <If when={page.signedIn() && page.notifications.error()}>
        <NotificationsFailure page={page} />
      </If>
      <If when={page.signedIn() && page.notifications.loading() && !page.notifications.snapshot()}>
        <NotificationsSkeleton
          frame={rowFrame()}
          cover={{ ...businessCover.card, borderRadius: radius('xl') }}
          paddingVertical={space('xs')}
        />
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
        <NotificationsEmpty description={t('notifications.description.desktop')} />
      </If>
      <If when={page.signedIn() && page.notifications.snapshot()}>
        <ContentArrival class="flex-1">
          <List
            ref={page.list}
            testID="notifications-list"
            viewport="parent"
            each={page.items()}
            keyExtractor={(item: NotificationItem) => item.id}
            estimatedItemSize={businessCover.card.height + 2 * space('sm')}
            class="w-full"
            contentStyle={{
              paddingVertical: space('xs'),
              paddingHorizontal: undefined,
              gap: space('sm'),
            }}
            onLayout={page.onLayout}
          >
            {(item) => (
              <DesktopNotificationRow item={item()} page={page} register={page.register} />
            )}
          </List>
        </ContentArrival>
      </If>
    </PageScroll>
  );
}

/**
 * The pointer row: the detail link and its read action sit on one line, and a message that only
 * repeats the episode is not shown twice.
 */
function DesktopNotificationRow(props: {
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
      <View class="shrink-0" style={businessCover.card}>
        <Cover
          src={props.item.drama?.cover_fallback || props.item.drama?.cover}
          title={notificationTitle(props.item)}
          variant="poster"
          class="w-full h-full"
          compactPlaceholder
        />
      </View>
      <View class="flex-1 min-w-0 flex-row flex-wrap items-center" style={{ gap: space('xs') }}>
        <View class="min-w-0 grow shrink basis-48" style={{ gap: space('xxs') }}>
          <View class="flex-row items-center" style={{ gap: space('xs') }}>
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
        <View class="flex-row flex-wrap max-w-full items-center" style={{ gap: space('xs') }}>
          <If when={!!props.item.drama}>
            <Button
              variant="ghost"
              size="sm"
              testID={`notification-detail-${props.item.id}`}
              ref={(ref) => register('detail', ref)}
              onPress={() => void props.page.open(props.item)}
              accessibilityLabel={t('library.action.viewDetailsLabel', {
                title: notificationTitle(props.item),
              })}
            >
              {t('library.action.viewDetails')}
              <Icon icon={ChevronRight} />
            </Button>
          </If>
          <If when={unread()}>
            <Button
              variant="outline"
              size="sm"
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
