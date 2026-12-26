import { View } from 'nsh';
import { t } from 'nsh/i18n';
import { RefreshCw } from 'nsh-icon-lucide';
import {
  MOBILE_RADIUS,
  MobileButton,
  MobileCardGroup,
  mobileCardStyle,
  MobileCoverRow,
} from '../../../ui/src/mobile';
import { FollowNotice } from '../FollowAction';
import { SignedOut } from '../SignedOut';
import { dramaTitle } from '../content-labels';
import {
  createFollowingPageState,
  followCaption,
  FollowingEmpty,
  FollowingSkeleton,
} from '../pages/Following';
import { PageScroll } from './PageScroll';
import { MobilePageHeader } from './PageHeader';
import type { Store } from '../store';

export function Following(props: { store: Store }) {
  const page = createFollowingPageState(props);
  const items = () => page.items();
  return (
    <PageScroll testID='following-page' onScrollSettled={page.capture}>
      <MobilePageHeader store={props.store} title={t('following.title')} testID='following' />
      <If when={!page.signedIn()}>
        <SignedOut
          subject='following'
          benefit={t('following.benefit')}
          testID='following-signed-out'
        />
      </If>
      <FollowNotice
        store={props.store}
        active={page.active()}
        testID='following-state'
        showInitialLoading={false}
      />
      <If when={page.signedIn() && items().length > 0}>
        <MobileButton
          variant='outline'
          size='sm'
          icon={RefreshCw}
          label={t('library.action.refresh')}
          testID='following-refresh'
          loading={page.follow.loading()}
          disabled={!page.active() || page.mutationPending()}
          onPress={page.refresh}
        />
      </If>
      <If when={page.signedIn() && page.follow.loading() && !page.follow.snapshot()}>
        <View style={mobileCardStyle({ radius: MOBILE_RADIUS.card })}>
          <FollowingSkeleton
            frame={{ class: 'rounded-xl bg-surface-subtle p-3', style: { gap: 8 } }}
            cover={{ width: 64, height: 88 }}
          />
        </View>
      </If>
      <If when={page.signedIn() && page.follow.snapshot() && !items().length}>
        <FollowingEmpty page={page} />
      </If>
      <If when={items().length > 0}>
        <MobileCardGroup testID='following-list'>
          <Each of={items()} key={(item) => item.series_id}>
            {(item) => (
              <MobileCoverRow
                divided={items().indexOf(item()) > 0}
                testID={`following-row-${item().series_id}`}
                title={item().drama
                  ? dramaTitle(item().drama!.title)
                  : t('library.contentUnavailable')}
                meta={followCaption(item())}
                cover={item().drama
                  ? item().drama!.cover_fallback || item().drama!.cover
                  : undefined}
                onPress={item().drama ? () => void page.openDetail(item()) : undefined}
                trailing={
                  <MobileButton
                    variant='outline'
                    size='sm'
                    label={t('following.action.unfollow')}
                    testID={`following-cancel-${item().series_id}`}
                    disabled={page.blocked()}
                    loading={page.pending(item().series_id)}
                    onPress={() => void page.cancel(item())}
                  />
                }
              />
            )}
          </Each>
        </MobileCardGroup>
      </If>
    </PageScroll>
  );
}
