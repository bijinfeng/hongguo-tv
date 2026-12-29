import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Button, Skeleton } from 'nsh-ui';
import {
  CardControl,
  CardControls,
  ContentArrival,
  controlMetrics,
  Cover,
  Notice,
  SkeletonRegion,
  space,
  tvFocusClass,
  UiText,
} from '../../../ui/src/tv';
import { cleanup, effect, fontScale, List, View, type ViewProps, type ViewRef } from 'nsh';
import { RefreshCw } from 'nsh-icon-lucide';
import { ReservationNotice } from './ReservationAction';
import { SignedOut } from '../SignedOut';
import { SignedOutLogin } from './SignedOut';
import { PageFrame } from './PageFrame';
import { useTvPresentation } from './presentation';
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
  class: 'flex-row flex-wrap items-center rounded-xl bg-surface-subtle',
  style: { gap: space('sm'), paddingHorizontal: space('sm'), paddingVertical: space('sm') },
});

function ReservationsSkeleton(props: {
  frame: { class?: string; style?: ViewProps['style'] };
  cover: ViewProps['style'];
}) {
  return (
    <SkeletonRegion
      label={t('reminders.loading')}
      testID='reservations-pending'
      class='flex-col'
      style={{ gap: space('sm'), paddingVertical: space('xs') }}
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
 * TV reservations composition. The list is its own scroll lane, and a remote lands on the
 * selected group's own button.
 */
export function Reservations(props: { store: Store }) {
  const page = createReservationsPageState(props);
  const presentation = useTvPresentation();
  let releasePrimary: (() => void) | undefined;
  const setPrimary = (ref: ViewRef) => {
    releasePrimary?.();
    releasePrimary = presentation.primaryRef('reservations', ref);
  };
  cleanup(() => releasePrimary?.());
  effect(() => {
    if (!page.active()) return;
    const primary = page.modeButton(page.mode());
    if (primary) setPrimary(primary);
  });
  return (
    <PageFrame testID='reservations-page'>
      <View class='flex-row flex-wrap items-center justify-between' style={{ gap: space('xs') }}>
        <UiText role='page'>{t('reminders.title')}</UiText>
        <Button
          variant='outline'
          class={tvFocusClass('action')}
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
      <View>
        <CardControls
          label={t('reminders.statusLabel')}
          onNavigate={page.noteFocusIntent}
          gap={space('sm')}
        >
          <Each of={reservationModes} key={(value) => value}>
            {(value) => (
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant='outline'
                    class={tvFocusClass('chip')}
                    selected={page.mode() === value()}
                    testID={`reservations-mode-${value()}`}
                    onPress={() => page.selectMode(value())}
                    accessibilityLabel={reservationModeLabel(value())}
                    ref={(controlNode) => {
                      control.ref(controlNode);
                      page.modeRef(value(), controlNode);
                      if (page.mode() === value()) {
                        setPrimary(controlNode);
                      }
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
            action={
              <SignedOutLogin
                store={props.store}
                subject='reservations'
                active={page.active()}
                entryRef={(ref) => setPrimary(ref)}
              />
            }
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
        showInitialLoading
      />
      <If when={page.signedIn() && page.reservations.loading() && !page.reservations.snapshot()}>
        <ReservationsSkeleton frame={rowFrame()} cover={businessCover.poster} />
      </If>
      <If when={page.signedIn() && page.reservations.snapshot() && !page.items().length}>
        <Notice message={page.emptyMessage()} />
        <View class='self-start'>
          <Button
            variant='outline'
            class={tvFocusClass('action')}
            testID='reservations-empty-calendar'
            onPress={page.openCalendar}
            accessibilityLabel={t('reminders.action.calendar')}
          >
            {t('reminders.action.calendar')}
          </Button>
        </View>
      </If>
      <If when={page.signedIn() && page.reservations.snapshot()}>
        <ContentArrival class='flex-1'>
          <List
            ref={page.list}
            testID='reservations-list'
            viewport='own'
            each={page.items()}
            keyExtractor={reservationItemId}
            estimatedItemSize={120 * fontScale()}
            class='flex-1'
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
  const title = () =>
    props.item.title
    || (props.item.drama ? dramaTitle(props.item.drama.title) : t('library.contentUnavailable'));
  return (
    <View
      class={rowFrame().class}
      style={rowFrame().style}
      testID={`reservations-row-${reservationItemId(props.item)}`}
    >
      <View class='shrink-0' style={businessCover.poster}>
        <Cover
          src={props.item.cover_fallback || props.item.cover}
          title={title()}
          compactPlaceholder
          class='w-full h-full'
        />
      </View>
      <View class='flex-1 min-w-0' style={{ gap: space('xs') }}>
        <View style={{ gap: space('xs') }}>
          <UiText role='content-title'>{title()}</UiText>
          <If when={reservationPublishLabel(props.item)}>
            <UiText role='body' tone='muted'>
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
        </View>
        <CardControls
          label={t('reminders.row.actionsLabel', { title: title() })}
          onNavigate={props.page.noteFocusIntent}
          class='flex-wrap'
        >
          <If when={reservationItemDrama(props.item)}>
            <CardControl
              enabled={() => true}
              render={(control) => (
                <Button
                  variant='outline'
                  class={tvFocusClass('action')}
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
                  class={tvFocusClass('action')}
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
        <If when={!props.item.reservation_id}>
          <UiText role='meta' tone='muted'>
            {t('reminders.cannotCancel')}
          </UiText>
        </If>
      </View>
    </View>
  );
}
