import { View } from 'nsh';
import { t } from 'nsh/i18n';
import { RefreshCw } from 'nsh-icon-lucide';
import {
  MOBILE_RADIUS,
  MobileButton,
  MobileCardGroup,
  mobileCardStyle,
  MobileCoverRow,
  MobileTag,
} from '../../../ui/src/mobile';
import { SignedOut } from '../SignedOut';
import {
  createNotificationsPageState,
  notificationDetail,
  NotificationsEmpty,
  NotificationsFailure,
  NotificationsMarkAll,
  NotificationsSkeleton,
  NotificationsStale,
  notificationTitle,
} from '../pages/Notifications';
import { PageScroll } from './PageScroll';
import { MobilePageHeader } from './PageHeader';
import type { Store } from '../store';

export function Notifications(props: { store: Store }) {
  const page = createNotificationsPageState(props);
  const items = () => page.items();
  return (
    <PageScroll testID='notifications-page'>
      <MobilePageHeader
        store={props.store}
        title={t('notifications.title')}
        testID='notifications'
      />
      <If when={!page.signedIn()}>
        <SignedOut
          subject='notifications'
          benefit={t('notifications.description.desktop')}
          testID='notifications-signed-out'
        />
      </If>
      <If when={page.signedIn()}>
        <View class='flex-row flex-wrap items-center' style={{ gap: 8 }}>
          <NotificationsMarkAll page={page} />
          <MobileButton
            variant='outline'
            size='sm'
            icon={RefreshCw}
            label={t('library.action.refresh')}
            testID='notifications-refresh'
            loading={page.notifications.loading()}
            disabled={!page.active() || page.mutationPending()}
            onPress={page.refresh}
          />
        </View>
      </If>
      <If when={page.signedIn() && page.notifications.error()}>
        <NotificationsFailure page={page} />
      </If>
      <If when={page.signedIn() && page.notifications.loading() && !page.notifications.snapshot()}>
        <View style={mobileCardStyle({ radius: MOBILE_RADIUS.card })}>
          <NotificationsSkeleton
            frame={{ class: 'rounded-xl bg-surface-subtle p-3', style: { gap: 8 } }}
            cover={{ width: 64, height: 88 }}
          />
        </View>
      </If>
      <If when={page.signedIn() && page.notifications.stale() && !page.notifications.error()}>
        <NotificationsStale page={page} />
      </If>
      <If
        when={page.signedIn() && page.notifications.snapshot() && !items().length
          && !page.notifications.loading()}
      >
        <NotificationsEmpty description={t('notifications.description.desktop')} />
      </If>
      <If when={items().length > 0}>
        <MobileCardGroup testID='notifications-list'>
          <Each of={items()} key={(item) => item.id}>
            {(item) => (
              <MobileCoverRow
                divided={items().indexOf(item()) > 0}
                testID={`notification-${item().id}`}
                title={notificationTitle(item())}
                meta={notificationDetail(item())}
                onPress={item().drama ? () => void page.open(item()) : undefined}
                trailing={
                  <If when={!item().read}>
                    <View style={{ alignItems: 'flex-end', gap: 6 }}>
                      <MobileTag label={t('notifications.unread')} tone='accent' />
                      <MobileButton
                        variant='soft'
                        size='sm'
                        label={t('notifications.action.markRead')}
                        testID={`notification-read-${item().id}`}
                        loading={page.reading(item().id)}
                        onPress={() => void page.markRead(item())}
                      />
                    </View>
                  </If>
                }
              />
            )}
          </Each>
        </MobileCardGroup>
      </If>
    </PageScroll>
  );
}
