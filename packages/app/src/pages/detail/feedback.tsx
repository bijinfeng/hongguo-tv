import { t } from 'nsh/i18n';
import { LibrarySyncNotice } from '../../LibrarySyncNotice';
import { FollowNotice } from '../../FollowAction';
import { ReservationAction, ReservationNotice } from '../../ReservationAction';
import { DetailExtras } from '../../DetailExtras';
import { Button, Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from 'nsh-ui';
import { focusClass, Notice } from '../../../../ui/src/index';
import { Icon } from 'nsh-icon';
import { Clapperboard } from 'nsh-icon-lucide';
import { Text, View } from 'nsh';

import type { DetailPageState } from './state';

/** Shared account and recovery feedback; the target view owns placement around it. */
export function DetailActionFeedback(props: { page: DetailPageState }) {
  const page = props.page;
  const actionActive = () => page.active();
  return (
    <>
      <FollowNotice store={page.store} active={actionActive()} testID='detail-follow-state' />
      <LibrarySyncNotice store={page.store} active={page.active()} testID='detail-library-sync' />
      <If when={page.favorite.message()}>
        <View class='gap-3'>
          <Notice testID='detail-favorite-error' error message={page.favorite.message() ?? ''} />
          <If when={page.favorite.retryable()}>
            <View class='flex-row'>
              <Button
                class={focusClass()}
                variant='outline'
                testID='detail-favorite-retry'
                onPress={() => void page.favorite.retry()}
                accessibilityLabel={page.favorite.retryLabel()}
              >
                {page.favorite.retryLabel()}
              </Button>
            </View>
          </If>
        </View>
      </If>
    </>
  );
}

/** Detail read status shared by both targets. */
export function DetailBrowseFeedback(props: { page: DetailPageState }) {
  const page = props.page;
  return (
    <>
      <If when={page.browse.error()}>
        <Notice
          testID='detail-episodes-error'
          error
          message={page.browse.error()}
          retry={page.browse.retry}
        />
      </If>
      <If when={page.browse.drama() && page.resume()?.video_id && !page.saved()}>
        <Notice message={t('detail.resumeUnavailable')} />
      </If>
    </>
  );
}

/** The season availability actions stay next to the season picker on both views. */
export function DetailSeasonAvailability(props: { page: DetailPageState }) {
  const page = props.page;
  const actionActive = () => page.active();
  return (
    <>
      <If when={page.seasons.availability() === 'upcoming'}>
        <Notice message={t('season.upcoming.notice')} />
        <View class='self-start'>
          <ReservationAction
            store={page.store}
            target={page.seasons.selected()?.reservation_id
              ? { kind: 'series', id: page.seasons.selected()!.reservation_id! }
              : undefined}
            active={actionActive()}
            testID='detail-reservation'
          />
        </View>
        <ReservationNotice
          store={page.store}
          active={actionActive()}
          testID='detail-reservation-state'
        />
      </If>
      <If when={page.seasons.availability() === 'unavailable'}>
        <Notice message={t('season.unavailable.notice')} />
      </If>
    </>
  );
}

/** Empty result copy remains owned by the selected season, not by the original route drama. */
export function DetailEmptyEpisodes(props: { page: DetailPageState }) {
  return (
    <If when={props.page.browse.drama() && !props.page.episodes().length}>
      <EmptyEpisodes />
    </If>
  );
}

function EmptyEpisodes() {
  return (
    <Empty testID='detail-empty-episodes'>
      <EmptyHeader>
        <EmptyMedia variant='icon'>
          <Icon icon={Clapperboard} />
        </EmptyMedia>
        <EmptyTitle>{t('detail.episodes.emptyTitle')}</EmptyTitle>
        <EmptyDescription>{t('detail.episodes.emptyDescription')}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

/** Actors and related works always follow the currently selected season detail. */
export function DetailExtrasSection(props: {
  page: DetailPageState;
  layout?: 'desktop' | 'tv';
  relatedLayout?: import('../../DetailExtras').RelatedLayout;
}) {
  const page = props.page;
  return (
    <>
      <If when={page.browse.loading() && !!page.episodes().length}>
        <Text testID='detail-extras-loading' class='text-base text-muted-foreground'>
          {t('detail.extras.loading')}
        </Text>
      </If>
      <DetailExtras
        detail={page.browse.detail()}
        collection={JSON.stringify([
          page.current().provider_id ?? 'hongguo',
          page.drama().series_id,
          page.drama().content_type ?? '',
          page.seasons.selectedId(),
          page.current().content_type ?? '',
        ])}
        active={page.active()}
        store={page.store}
        layout={props.layout}
        relatedLayout={props.relatedLayout}
      />
    </>
  );
}
