import { t } from 'nsh/i18n';
import { Skeleton } from 'nsh-longbridge';
import { SkeletonRegion, space } from '../../../ui/src/index';
import { cleanup, effect, signal, View, type ViewProps, type ViewRef } from 'nsh';

import type { ReservationItem } from '../../../core-client/src/index';
import type { Store } from '../store';
import {
  afterPersonalLayout,
  type BusinessRowLayout,
  createPersonalList,
  createPersonalPageFocus,
  createPersonalRowActions,
  createPersonalRowFocus,
  personalAccountScope,
  type PersonalRowRegister,
} from '../business-row';
import type { PersonalListSource } from './personal-list';
import {
  reservationItemDrama,
  reservationItemId,
  reservationItemTarget,
  type ReservationMode,
  reservationModeLabel,
  sameReservationTarget,
} from './reservation-labels';

export { reservationItemId, reservationPublishLabel } from './reservation-labels';

export type ReservationsRegister = PersonalRowRegister;

type Action = 'open' | 'cancel';

/** The group and its view state; membership and writes go through the reservation controller. */
export function createReservationsPageState(props: { store: Store }) {
  const reservations = props.store.reservations;
  const mode = signal<ReservationMode>('upcoming');
  const signedIn = () => props.store.account()?.logged_in === true;
  const items = () =>
    (reservations.snapshot()?.items ?? []).filter((item) => item.online === (mode() === 'online'));
  const emptyMessage = () => {
    const status = reservationModeLabel(mode());
    return reservations.stale()
      ? t('reminders.empty.stale', { status })
      : t('reminders.empty.none', { status });
  };
  const focus = createPersonalPageFocus({
    scope: () => personalAccountScope(props.store.account()),
    section: mode,
    present: () => props.store.activePage('reservations'),
    intent: props.store.focusGuard,
  });
  const list = createPersonalList({
    focus,
    items,
    id: reservationItemId,
    snapshot: reservations.snapshot,
    section: mode,
  });
  const rows = createPersonalRowFocus(list.list);
  const modeRefs = new Map<ReservationMode, ViewRef>();
  const blocked = () => reservations.loading() || reservations.busy() || reservations.stale();
  const restoreSource = (source: PersonalListSource, id: string, kind: Action) => {
    if (!focus.active() || !source.stamp.current()) return;
    const stamp = focus.stamp();
    list.restoreSource(source);
    rows.queue(stamp.live, () => {
      const destination = list.destination(source.ids, id);
      const item = destination && items()[list.indexOf(destination)];
      const canOpen = item && reservationItemDrama(item);
      const canCancel = item && item.reservation_id;
      if (!canOpen && !canCancel) return { ref: modeRefs.get(mode()) };
      const action = canOpen && (kind === 'open' || !canCancel) ? 'open' : 'cancel';
      if (action === 'cancel' && blocked()) return;
      return { row: `${action}:${destination}`, align: 'nearest' };
    });
  };
  const openDetail = async (item: ReservationItem) => {
    const drama = reservationItemDrama(item);
    if (!focus.active() || !drama) return;
    props.store.noteFocusIntent();
    const id = reservationItemId(item);
    const source = await list.capture();
    if (!source?.stamp.live() || !source.ids.includes(id)) return;
    let returned = false;
    props.store.open(drama, () => {
      if (returned) return;
      returned = true;
      restoreSource(source, id, 'open');
    });
  };
  const cancel = async (item: ReservationItem) => {
    if (!focus.active() || !item.reservation_id || !reservations.snapshot() || blocked()) return;
    props.store.noteFocusIntent();
    const id = reservationItemId(item);
    const source = await list.capture();
    if (!source?.stamp.live() || !source.ids.includes(id) || blocked()) return;
    try {
      await reservations.set(reservationItemTarget(item), false);
      if (source.stamp.live() && !blocked() && list.indexOf(id) < 0) {
        restoreSource(source, id, 'cancel');
      }
    } catch {
      // The controller keeps the original uncertain target and its recovery state.
    }
  };
  const refresh = () => {
    if (focus.active()) {
      props.store.noteFocusIntent();
      void reservations.refresh().catch(() => {});
    }
  };
  const openCalendar = () => {
    props.store.noteFocusIntent();
    props.store.navigate('calendar');
    props.store.restoreFocus();
  };
  const selectMode = (value: ReservationMode) => {
    props.store.noteFocusIntent();
    modeRefs.get(value)?.focus();
    mode.set(value);
  };
  effect(() => {
    void reservations.snapshot();
    if (!blocked()) rows.wake();
  });
  effect(() => {
    mode();
    rows.clear();
    if (!focus.active()) return;
    cleanup(
      afterPersonalLayout(focus, () => {
        if (list.anchor()) list.restoreAnchor();
        else list.list()?.scrollToOffset({ offset: 0, animated: false });
      }),
    );
  });
  return {
    reservations,
    mode,
    items,
    signedIn,
    active: focus.active,
    emptyMessage,
    blocked,
    mutationPending: () => reservations.mutation()?.state === 'pending',
    /** This row's cancellation is in flight. */
    pending: (item: ReservationItem) =>
      sameReservationTarget(reservations.mutation()?.target, reservationItemTarget(item))
      && reservations.mutation()?.state === 'pending',
    register: rows.register,
    list: list.attach,
    modeRef: (value: ReservationMode, ref: ViewRef) => {
      modeRefs.set(value, ref);
      rows.wake();
    },
    modeButton: (value: ReservationMode) => modeRefs.get(value),
    noteFocusIntent: props.store.noteFocusIntent,
    selectMode,
    refresh,
    openCalendar,
    openDetail,
    cancel,
    capture: list.remember,
    onLayout: rows.wake,
  };
}

export type ReservationsPageState = ReturnType<typeof createReservationsPageState>;

export function reservationRowActions(props: {
  item: ReservationItem;
  register: ReservationsRegister;
}) {
  return createPersonalRowActions<Action>({
    kinds: ['open', 'cancel'],
    id: () => reservationItemId(props.item),
    available: (kind) =>
      !!(kind === 'open' ? reservationItemDrama(props.item) : props.item.reservation_id),
    register: props.register,
  });
}

/** First load uses the row geometry supplied by the page that owns the viewport. */
export function ReservationsSkeleton(props: {
  frame: BusinessRowLayout;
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
