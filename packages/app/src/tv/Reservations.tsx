import { Icon } from 'nsh-icon';
import { Button } from 'nsh-longbridge';
import {
  CardControl,
  CardControls,
  ContentArrival,
  Cover,
  Notice,
  UiText,
  controlMetrics,
  space,
  tvFocusClass,
} from '@hongguo/ui';
import { List, View, effect, fontScale } from 'nsh';
import { RefreshCw } from 'nsh-icon-lucide';
import { ReservationNotice } from '../ReservationAction';
import { SignedOut, SignedOutLogin } from '../SignedOut';
import { PageFrame } from './PageFrame';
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
  class: 'flex-row flex-wrap items-center rounded-xl bg-surface-subtle',
  style: { gap: space('sm'), paddingHorizontal: space('sm'), paddingVertical: space('sm') },
});

/**
 * TV reservations composition. The list is its own scroll lane, and a remote lands on the
 * selected group's own button.
 */
export function Reservations(props: { store: Store }) {
  const page = createReservationsPageState(props);
  effect(() => {
    if (!page.active()) return;
    const primary = page.modeButton(page.mode());
    if (primary) props.store.primaryRef('reservations', primary);
  });
  return (
    <PageFrame testID="reservations-page" gap={space('xs')}>
      <View class="flex-row flex-wrap items-center justify-between" style={{ gap: space('xs') }}>
        <UiText role="page">预约</UiText>
        <Button
          variant="outline"
          class={tvFocusClass('action')}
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
      <View>
        <CardControls label="预约状态" onNavigate={page.noteFocusIntent} gap={space('sm')}>
          <Each of={reservationModes} key={(value) => value}>
            {(value) => (
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant="outline"
                    class={tvFocusClass('chip')}
                    selected={page.mode() === value()}
                    testID={`reservations-mode-${value()}`}
                    onPress={() => page.selectMode(value())}
                    accessibilityLabel={reservationModeLabel(value())}
                    ref={(controlNode) => {
                      control.ref(controlNode);
                      page.modeRef(value(), controlNode);
                      if (page.mode() === value())
                        props.store.primaryRef('reservations', controlNode);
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
            action={
              <SignedOutLogin
                store={props.store}
                subject="reservations"
                active={page.active()}
                entryRef={(ref) => props.store.primaryRef('reservations', ref)}
              />
            }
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
        showInitialLoading
      />
      <If when={page.signedIn() && page.reservations.loading() && !page.reservations.snapshot()}>
        <ReservationsSkeleton frame={rowFrame()} cover={businessCover.poster} />
      </If>
      <If when={page.signedIn() && page.reservations.snapshot() && !page.items().length}>
        <Notice message={page.emptyMessage()} />
        <View class="self-start">
          <Button
            variant="outline"
            class={tvFocusClass('action')}
            testID="reservations-empty-calendar"
            onPress={page.openCalendar}
            accessibilityLabel="去上新日历"
          >
            {'去上新日历'}
          </Button>
        </View>
      </If>
      <If when={page.signedIn() && page.reservations.snapshot()}>
        <ContentArrival class="flex-1">
          <List
            ref={page.list}
            testID="reservations-list"
            viewport="own"
            each={page.items()}
            keyExtractor={reservationItemId}
            estimatedItemSize={120 * fontScale()}
            class="flex-1"
            contentStyle={{
              paddingVertical: space('xs'),
              paddingHorizontal: space('xs'),
              gap: space('sm'),
            }}
            onLayout={page.onLayout}
            onScroll={() => {
              if (page.active()) void page.capture();
            }}
          >
            {(item) => <TvReservationRow item={item()} page={page} register={page.register} />}
          </List>
        </ContentArrival>
      </If>
    </PageFrame>
  );
}

/** The remote-sized row: its actions sit under the description, with a focus ring of their own. */
function TvReservationRow(props: {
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
      <View class="shrink-0" style={businessCover.poster}>
        <Cover
          src={props.item.cover_fallback || props.item.cover}
          title={title()}
          class="w-full h-full"
        />
      </View>
      <View class="flex-1 min-w-0" style={{ gap: space('xs') }}>
        <View style={{ gap: space('xs') }}>
          <UiText role="content-title">{title()}</UiText>
          <If when={reservationPublishLabel(props.item)}>
            <UiText role="body" tone="muted">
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
        </View>
        <CardControls
          label={`${title()}的预约操作`}
          onNavigate={props.page.noteFocusIntent}
          class="flex-wrap"
        >
          <If when={reservationItemDrama(props.item)}>
            <CardControl
              enabled={() => true}
              render={(control) => (
                <Button
                  variant="outline"
                  class={tvFocusClass('action')}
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
                  class={tvFocusClass('action')}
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
        <If when={!props.item.reservation_id}>
          <UiText role="meta" tone="muted">
            暂时无法取消预约
          </UiText>
        </If>
      </View>
    </View>
  );
}
