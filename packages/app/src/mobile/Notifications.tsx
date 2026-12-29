import { View } from 'nsh';
import { t } from 'nsh/i18n';
import { BellRing, RefreshCw } from 'nsh-icon-lucide';
import {
  MOBILE_RADIUS,
  MobileButton,
  MobileCardGroup,
  mobileCardStyle,
  MobileCoverRow,
  MobileEmpty,
  MobileTag,
} from '../../../ui/src/mobile';
import { MobileSignedOut } from './SignedOut';
import { createNotificationsPageState } from './notifications-state';
import { notificationDetail, notificationTitle } from '../pages/Notifications';
import {
  NotificationsFailure,
  NotificationsSkeleton,
  NotificationsStale,
} from './notification-views';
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
        <MobileSignedOut
          store={props.store}
          subject='notifications'
          benefit={t('notifications.description.desktop')}
          testID='notifications-signed-out'
          loginTestID='notifications-login'
        />
      </If>
      <If when={page.signedIn()}>
        <View class='flex-row flex-wrap items-center' style={{ gap: 8 }}>
          <If when={page.items().some((item) => !item.read)}>
            <MobileButton
              variant='soft'
              size='sm'
              label={t('notifications.markAllRead')}
              testID='notifications-mark-all'
              loading={page.notifications.mutation()?.all === true}
              disabled={page.notifications.busy() || !page.active()}
              onPress={page.markAll}
            />
          </If>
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
        <MobileEmpty
          icon={BellRing}
          title={t('notifications.empty.title')}
          description={t('notifications.description.desktop')}
          testID='notifications-empty'
        />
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
