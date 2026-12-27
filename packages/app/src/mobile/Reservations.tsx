import { View } from 'nsh';
import { t } from 'nsh/i18n';
import { Calendar } from 'nsh-icon-lucide';

import {
  MOBILE_RADIUS,
  MobileButton,
  MobileCardGroup,
  mobileCardStyle,
  MobileCoverRow,
  MobileSectionTabs,
  MobileText,
} from '../../../ui/src/mobile';
import { MobileSignedOut } from './SignedOut';
import { ReservationNotice } from '../ReservationAction';
import { dramaTitle } from '../content-labels';
import {
  createReservationsPageState,
  type ReservationsPageState,
  ReservationsSkeleton,
} from '../pages/Reservations';
import {
  reservationItemDrama,
  reservationItemId,
  type ReservationMode,
  reservationModeLabel,
  reservationModes,
  reservationPublishLabel,
} from '../pages/reservation-labels';
import { PageScroll } from './PageScroll';
import { MobilePageHeader } from './PageHeader';
import type { ReservationItem } from '../../../core-client/src/index';
import type { Store } from '../store';

export function Reservations(props: { store: Store }) {
  const page = createReservationsPageState(props);
  const items = () => page.items();
  return (
    <PageScroll testID='reservations-page' onScrollSettled={page.capture}>
      <MobilePageHeader
        store={props.store}
        title={t('mobile.mine.reservations')}
        testID='reservations'
      />
      <MobileSectionTabs
        accessibilityLabel={t('reminders.title')}
        value={page.mode()}
        onChange={(value) => page.selectMode(value as ReservationMode)}
        testID='reservations-modes'
        items={reservationModes.map((mode) => ({
          value: mode,
          label: reservationModeLabel(mode),
          testID: `reservations-mode-${mode}`,
        }))}
      />
      <If when={!page.signedIn()}>
        <MobileSignedOut
          store={props.store}
          subject='reservations'
          benefit={t('reminders.benefit')}
          testID='reservations-signed-out'
          loginTestID='reservations-login'
        />
      </If>
      <ReservationNotice
        store={props.store}
        active={page.active()}
        testID='reservations-state'
        showInitialLoading={false}
      />
      <If when={page.signedIn() && page.reservations.loading() && !page.reservations.snapshot()}>
        <View style={mobileCardStyle({ radius: MOBILE_RADIUS.card })}>
          <ReservationsSkeleton
            frame={{ class: 'rounded-xl bg-surface-subtle p-3', style: { gap: 8 } }}
            cover={{ width: 64, height: 88 }}
          />
        </View>
      </If>
      <If when={page.signedIn() && page.reservations.snapshot() && !items().length}>
        <View style={mobileCardStyle({ radius: MOBILE_RADIUS.card })}>
          <View style={{ padding: 18, gap: 12, alignItems: 'center' }}>
            <MobileText role='body' tone='muted' testID='reservations-empty'>
              {page.emptyMessage()}
            </MobileText>
            <MobileButton
              variant='soft'
              size='sm'
              icon={Calendar}
              label={t('reminders.action.calendar')}
              testID='reservations-empty-calendar'
              onPress={page.openCalendar}
            />
          </View>
        </View>
      </If>
      <If when={items().length > 0}>
        <MobileCardGroup testID='reservations-list'>
          <Each of={items()} key={reservationItemId}>
            {(item) => (
              <ReservationRow
                item={item()}
                page={page}
                divided={items().indexOf(item()) > 0}
              />
            )}
          </Each>
        </MobileCardGroup>
      </If>
    </PageScroll>
  );
}

function ReservationRow(
  props: { item: ReservationItem; page: ReservationsPageState; divided: boolean },
) {
  const title = () =>
    props.item.title
    || (props.item.drama ? dramaTitle(props.item.drama.title) : t('library.contentUnavailable'));
  const id = reservationItemId(props.item);
  const drama = reservationItemDrama(props.item);
  return (
    <MobileCoverRow
      divided={props.divided}
      testID={`reservations-row-${id}`}
      title={title()}
      meta={reservationPublishLabel(props.item)}
      cover={props.item.cover_fallback || props.item.cover}
      onPress={drama ? () => void props.page.openDetail(props.item) : undefined}
      trailing={
        <If
          when={!!props.item.reservation_id}
          else={
            <View style={{ maxWidth: 90 }}>
              <MobileText role='caption' tone='muted'>{t('reminders.cannotCancel')}</MobileText>
            </View>
          }
        >
          <MobileButton
            variant='outline'
            size='sm'
            label={t('reminders.action.cancel')}
            testID={`reservations-cancel-${id}`}
            disabled={props.page.blocked()}
            loading={props.page.pending(props.item)}
            onPress={() => void props.page.cancel(props.item)}
          />
        </If>
      }
    />
  );
}
