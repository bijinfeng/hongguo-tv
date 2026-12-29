import { Skeleton } from 'nsh-ui';
import { View, type ViewProps } from 'nsh';
import { Notice } from '../../../ui/src/mobile';
import { space } from '../../../ui/src/index';
import { t } from 'nsh/i18n';
import type { NotificationsPageState } from './notifications-state';

/** Mobile notification loading rows retain the caller's supplied geometry. */
export function NotificationsSkeleton(props: {
  frame: { class?: string; style?: ViewProps['style'] };
  cover: ViewProps['style'];
  paddingVertical?: number;
}) {
  return (
    <View style={{ gap: space('sm'), paddingVertical: props.paddingVertical }}>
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
    </View>
  );
}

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

export function NotificationsStale(props: { page: NotificationsPageState }) {
  return <Notice message={t('notifications.stale')} retry={props.page.refresh} />;
}
