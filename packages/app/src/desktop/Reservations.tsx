import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Button, Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle, Skeleton } from 'nsh-ui';
import {
  CardControl,
  CardControls,
  ContentArrival,
  controlMetrics,
  Cover,
  radius,
  SkeletonRegion,
  space,
  UiText,
} from '../../../ui/src/desktop';
import { List, View, type ViewProps } from 'nsh';
import { CalendarDays, ChevronRight, RefreshCw } from 'nsh-icon-lucide';
import { ReservationNotice } from './ReservationAction';
import { SignedOut } from '../SignedOut';
import { PageScroll } from './PageScroll';
import { businessCover } from '../business-row';
import { dramaTitle } from '../content-labels';
import {
  createReservationsPageState,
  reservationRowActions,
  type ReservationsPageState,
  type ReservationsRegister,
} from './reservations-state';
import {
  reservationItemDrama,
  reservationItemId,
  reservationModeLabel,
  reservationModes,
  reservationPublishLabel,
} from '../pages/reservation-labels';

import type { ReservationItem } from '../../../core-client/src/index';
import type { Store } from '../store';

const rowFrame = () => ({
  class: 'flex-row items-center rounded-xl bg-surface-subtle',
  style: { gap: space('md'), paddingHorizontal: space('md'), paddingVertical: space('sm') },
});

function ReservationsSkeleton(props: {
  frame: { class?: string; style?: ViewProps['style'] };
  cover: ViewProps['style'];
  paddingVertical?: number;
}) {
  return (
    <SkeletonRegion
      label={t('reminders.loading')}
      testID='reservations-pending'
      class='flex-col'
      style={{ gap: space('sm'), paddingVertical: props.paddingVertical }}
    >
      <Each of={[0, 1, 2]}>
        {() => (
          <View class={props.frame.class} style={props.frame.style} accessibilityElementsHidden>
            <Skeleton style={props.cover} />
            <View class='flex-1' style={{ gap: space('xs') }}>
              <Skeleton style={{ width: '40%', height: 16 }} />
              <Skeleton style={{ width: '26%', height: 12 }} />
            </View>
          </View>
        )}
      </Each>
    </SkeletonRegion>
  );
}

/**
 * Desktop reservations composition: the page scrolls, so the groups, notices and rows travel
 * together.
 */
export function Reservations(props: { store: Store }) {
  const page = createReservationsPageState(props);
  return (
    <PageScroll
      testID='reservations-page'
      top={24}
      gap={space('md')}
      onScrollSettled={page.capture}
    >
      <View class='flex-row flex-wrap items-center justify-between' style={{ gap: space('md') }}>
        <UiText role='page'>{t('reminders.title')}</UiText>
        <Button
          variant='outline'
          testID='reservations-refresh'
          loading={page.reservations.loading()}
          disabled={!page.signedIn() || !page.active() || page.mutationPending()}
          onPress={page.refresh}
          accessibilityLabel={t('library.action.refresh')}
        >
          <Icon icon={RefreshCw} size={controlMetrics('md').iconSize} />
          {t('library.action.refresh')}
        </Button>
      </View>
      <View class='self-start rounded-lg bg-surface-subtle' style={{ padding: space('xxs') }}>
        <CardControls
          label={t('reminders.statusLabel')}
          onNavigate={page.noteFocusIntent}
          gap={space('xxs')}
        >
          <Each of={reservationModes} key={(value) => value}>
            {(value) => (
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant={page.mode() === value() ? 'secondary' : 'ghost'}
                    size='sm'
                    selected={page.mode() === value()}
                    testID={`reservations-mode-${value()}`}
                    onPress={() => page.selectMode(value())}
                    accessibilityLabel={reservationModeLabel(value())}
                    ref={(controlNode) => {
                      control.ref(controlNode);
                      page.modeRef(value(), controlNode);
                    }}
                    onFocus={() => {
                      control.onFocus();
                    }}
                    onBlur={() => {
                      control.onBlur();
                    }}
                  >
                    {reservationModeLabel(value())}
                  </Button>
                )}
              />
            )}
          </Each>
        </CardControls>
      </View>
      <If when={!page.signedIn()}>
        <View class='rounded-xl bg-surface-subtle'>
          <SignedOut
            testID='reservations-signed-out'
            subject='reservations'
            benefit={t('reminders.benefit')}
          />
        </View>
      </If>
      <ReservationNotice
        store={props.store}
        active={page.active()}
        testID='reservations-state'
        showInitialLoading={false}
      />
      <If when={page.signedIn() && page.reservations.loading() && !page.reservations.snapshot()}>
        <ReservationsSkeleton
          frame={rowFrame()}
          cover={{ ...businessCover.card, borderRadius: radius('xl') }}
          paddingVertical={space('xs')}
        />
      </If>
      <If when={page.signedIn() && page.reservations.snapshot() && !page.items().length}>
        <View class='rounded-xl bg-surface-subtle'>
          <Empty testID='reservations-empty'>
            <EmptyHeader>
              <EmptyMedia variant='icon'>
                <Icon icon={CalendarDays} />
              </EmptyMedia>
              <EmptyTitle>{page.emptyMessage()}</EmptyTitle>
            </EmptyHeader>
            <EmptyContent>
              <Button
                variant='outline'
                testID='reservations-empty-calendar'
                onPress={page.openCalendar}
                accessibilityLabel={t('reminders.action.calendar')}
              >
                {t('reminders.action.calendar')}
              </Button>
            </EmptyContent>
          </Empty>
        </View>
      </If>
      <If when={page.signedIn() && page.reservations.snapshot()}>
        <ContentArrival class='flex-1'>
          <List
            ref={page.list}
            testID='reservations-list'
            viewport='parent'
            each={page.items()}
            keyExtractor={reservationItemId}
            estimatedItemSize={businessCover.card.height + 2 * space('sm')}
            class='w-full'
            contentStyle={{
              paddingVertical: space('xs'),
              paddingHorizontal: undefined,
              gap: space('sm'),
            }}
            onLayout={page.onLayout}
          >
            {(item) => <DesktopReservationRow item={item()} page={page} register={page.register} />}
          </List>
        </ContentArrival>
      </If>
    </PageScroll>
  );
}

/** The pointer row: the description on the left, the detail link and its cancel on the right. */
function DesktopReservationRow(props: {
  item: ReservationItem;
  page: ReservationsPageState;
  register: ReservationsRegister;
}) {
  const register = reservationRowActions(props);
  const title = () =>
    props.item.title
    || (props.item.drama ? dramaTitle(props.item.drama.title) : t('library.contentUnavailable'));
  return (
    <View
      class={rowFrame().class}
      style={rowFrame().style}
      testID={`reservations-row-${reservationItemId(props.item)}`}
    >
      <View class='shrink-0' style={businessCover.card}>
        <Cover
          src={props.item.cover_fallback || props.item.cover}
          title={title()}
          class='w-full h-full'
          compactPlaceholder
        />
      </View>
      <View class='flex-1 min-w-0 flex-row flex-wrap items-center' style={{ gap: space('sm') }}>
        <View class='min-w-0 grow shrink basis-48' style={{ gap: space('xxs') }}>
          <UiText role='content-title'>{title()}</UiText>
          <If when={reservationPublishLabel(props.item)}>
            <UiText role='meta' tone='muted'>
              {reservationPublishLabel(props.item)}
            </UiText>
          </If>
          <If when={props.item.tags.length}>
            <UiText role='meta' tone='muted'>
              {props.item.tags.join(' · ')}
            </UiText>
          </If>
          <If when={props.item.intro}>
            <UiText role='meta' lines={3}>
              {props.item.intro}
            </UiText>
          </If>
          <If when={!props.item.reservation_id}>
            <UiText role='meta' tone='muted'>
              {t('reminders.cannotCancel')}
            </UiText>
          </If>
        </View>
        <If when={props.item.reservation_id || reservationItemDrama(props.item)}>
          <CardControls
            label={t('reminders.row.actionsLabel', { title: title() })}
            onNavigate={props.page.noteFocusIntent}
            class='flex-wrap max-w-full'
          >
            <If when={reservationItemDrama(props.item)}>
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant='ghost'
                    size='sm'
                    testID={`reservations-open-${reservationItemId(props.item)}`}
                    onPress={() => void props.page.openDetail(props.item)}
                    accessibilityLabel={t('library.action.viewDetailsLabel', {
                      title: title(),
                    })}
                    ref={(controlNode) => {
                      control.ref(controlNode);
                      register('open', controlNode);
                    }}
                    onFocus={() => {
                      control.onFocus();
                    }}
                    onBlur={() => {
                      control.onBlur();
                    }}
                  >
                    {t('library.action.viewDetails')}
                    <Icon icon={ChevronRight} />
                  </Button>
                )}
              />
            </If>
            <If when={props.item.reservation_id}>
              <CardControl
                enabled={() => !props.page.blocked()}
                render={(control) => (
                  <Button
                    variant='outline'
                    size='sm'
                    testID={`reservations-cancel-${reservationItemId(props.item)}`}
                    loading={props.page.pending(props.item)}
                    disabled={props.page.blocked()}
                    onPress={() => void props.page.cancel(props.item)}
                    accessibilityLabel={t('reminders.action.cancelLabel', {
                      title: title(),
                    })}
                    ref={(controlNode) => {
                      control.ref(controlNode);
                      register('cancel', controlNode);
                    }}
                    onFocus={() => {
                      control.onFocus();
                    }}
                    onBlur={() => {
                      control.onBlur();
                    }}
                  >
                    {t('reminders.action.cancel')}
                  </Button>
                )}
              />
            </If>
          </CardControls>
        </If>
      </View>
    </View>
  );
}
