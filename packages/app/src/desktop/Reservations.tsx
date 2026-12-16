import { Icon } from 'nsh-icon';
import { Button, Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from 'nsh-longbridge';
import {
  CardControl,
  CardControls,
  ContentArrival,
  Cover,
  UiText,
  controlMetrics,
  radius,
  space,
} from '@hongguo/ui';
import { List, View } from 'nsh';
import { CalendarDays, ChevronRight, RefreshCw } from 'nsh-icon-lucide';
import { ReservationNotice } from '../ReservationAction';
import { SignedOut } from '../SignedOut';
import { PageScroll } from './PageScroll';
import { businessCover } from '../business-row';
import {
  ReservationsSkeleton,
  createReservationsPageState,
  reservationRowActions,
  type ReservationsPageState,
  type ReservationsRegister,
} from '../pages/Reservations';
import {
  reservationItemDrama,
  reservationItemId,
  reservationModeLabel,
  reservationModes,
  reservationPublishLabel,
} from '../pages/reservation-labels';

import type { ReservationItem } from '@hongguo/core-client';
import type { Store } from '../store';

const rowFrame = () => ({
  class: 'flex-row items-center rounded-xl bg-surface-subtle',
  style: { gap: space('md'), paddingHorizontal: space('md'), paddingVertical: space('sm') },
});

/**
 * Desktop reservations composition: the page scrolls, so the groups, notices and rows travel
 * together.
 */
export function Reservations(props: { store: Store }) {
  const page = createReservationsPageState(props);
  return (
    <PageScroll
      testID="reservations-page"
      top={24}
      gap={space('md')}
      onScrollSettled={page.capture}
    >
      <View class="flex-row flex-wrap items-center justify-between" style={{ gap: space('md') }}>
        <UiText role="page">预约</UiText>
        <Button
          variant="outline"
          testID="reservations-refresh"
          loading={page.reservations.loading()}
          disabled={!page.signedIn() || !page.active() || page.mutationPending()}
          onPress={page.refresh}
          accessibilityLabel="刷新"
        >
          <Icon icon={RefreshCw} size={controlMetrics('md').iconSize} />
          {'刷新'}
        </Button>
      </View>
      <View class="self-start rounded-lg bg-surface-subtle" style={{ padding: space('xxs') }}>
        <CardControls label="预约状态" onNavigate={page.noteFocusIntent} gap={space('xxs')}>
          <Each of={reservationModes} key={(value) => value}>
            {(value) => (
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant={page.mode() === value() ? 'secondary' : 'ghost'}
                    size="sm"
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
        <View class="rounded-xl bg-surface-subtle">
          <SignedOut
            testID="reservations-signed-out"
            subject="reservations"
            benefit="在未上线的剧集上点「预约」，上线时会提醒你。"
          />
        </View>
      </If>
      <ReservationNotice
        store={props.store}
        active={page.active()}
        testID="reservations-state"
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
        <View class="rounded-xl bg-surface-subtle">
          <Empty testID="reservations-empty">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Icon icon={CalendarDays} />
              </EmptyMedia>
              <EmptyTitle>{page.emptyMessage()}</EmptyTitle>
            </EmptyHeader>
            <EmptyContent>
              <Button
                variant="outline"
                testID="reservations-empty-calendar"
                onPress={page.openCalendar}
                accessibilityLabel="去上新日历"
              >
                {'去上新日历'}
              </Button>
            </EmptyContent>
          </Empty>
        </View>
      </If>
      <If when={page.signedIn() && page.reservations.snapshot()}>
        <ContentArrival class="flex-1">
          <List
            ref={page.list}
            testID="reservations-list"
            viewport="parent"
            each={page.items()}
            keyExtractor={reservationItemId}
            estimatedItemSize={businessCover.card.height + 2 * space('sm')}
            class="w-full"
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
  const title = () => props.item.title || props.item.drama?.title || '内容暂不可用';
  return (
    <View
      class={rowFrame().class}
      style={rowFrame().style}
      testID={`reservations-row-${reservationItemId(props.item)}`}
    >
      <View class="shrink-0" style={businessCover.card}>
        <Cover
          src={props.item.cover_fallback || props.item.cover}
          title={title()}
          class="w-full h-full"
          compactPlaceholder
        />
      </View>
      <View class="flex-1 min-w-0 flex-row flex-wrap items-center" style={{ gap: space('sm') }}>
        <View class="min-w-0 grow shrink basis-48" style={{ gap: space('xxs') }}>
          <UiText role="content-title">{title()}</UiText>
          <If when={reservationPublishLabel(props.item)}>
            <UiText role="meta" tone="muted">
              {reservationPublishLabel(props.item)}
            </UiText>
          </If>
          <If when={props.item.tags.length}>
            <UiText role="meta" tone="muted">
              {props.item.tags.join(' · ')}
            </UiText>
          </If>
          <If when={props.item.intro}>
            <UiText role="meta" lines={3}>
              {props.item.intro}
            </UiText>
          </If>
          <If when={!props.item.reservation_id}>
            <UiText role="meta" tone="muted">
              暂时无法取消预约
            </UiText>
          </If>
        </View>
        <If when={props.item.reservation_id || reservationItemDrama(props.item)}>
          <CardControls
            label={`${title()}的预约操作`}
            onNavigate={props.page.noteFocusIntent}
            class="flex-wrap max-w-full"
          >
            <If when={reservationItemDrama(props.item)}>
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant="ghost"
                    size="sm"
                    testID={`reservations-open-${reservationItemId(props.item)}`}
                    onPress={() => void props.page.openDetail(props.item)}
                    accessibilityLabel={`查看${title()}详情`}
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
                    {'查看详情'}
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
                    variant="outline"
                    size="sm"
                    testID={`reservations-cancel-${reservationItemId(props.item)}`}
                    loading={props.page.pending(props.item)}
                    disabled={props.page.blocked()}
                    onPress={() => void props.page.cancel(props.item)}
                    accessibilityLabel={`取消预约${title()}`}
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
                    {'取消预约'}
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
