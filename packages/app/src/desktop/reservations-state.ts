import { cleanup, effect, signal, type ViewRef } from 'nsh';

import type { ReservationItem } from '../../../core-client/src/index';
import type { Store } from '../store';
import {
  afterPersonalLayout,
  createPersonalList,
  createPersonalPageFocus,
  createPersonalRowActions,
  createPersonalRowFocus,
  personalAccountScope,
  type PersonalRowRegister,
} from '../business-row';
import type { PersonalListSource } from '../pages/personal-list';
import {
  createReservationsPageModel,
  reservationItemDrama,
  reservationItemId,
  reservationItemTarget,
  type ReservationMode,
} from '../pages/reservations/model';

export type ReservationsRegister = PersonalRowRegister;
type Action = 'open' | 'cancel';

/** Desktop reservations state owns mode, list refs, return focus and mutation recovery. */
export function createReservationsPageState(props: { store: Store }) {
  const model = createReservationsPageModel(props);
  const mode = signal<ReservationMode>('upcoming');
  const focus = createPersonalPageFocus({
    scope: () => personalAccountScope(props.store.account()),
    section: mode,
    present: () => props.store.activePage('reservations'),
    intent: props.store.focusGuard,
  });
  const items = () => model.items(mode);
  const list = createPersonalList({
    focus,
    items,
    id: reservationItemId,
    snapshot: model.reservations.snapshot,
    section: mode,
  });
  const rows = createPersonalRowFocus(list.list);
  const modeRefs = new Map<ReservationMode, ViewRef>();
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
      if (action === 'cancel' && model.blocked()) return;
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
    if (
      !focus.active() || !item.reservation_id || !model.reservations.snapshot() || model.blocked()
    ) return;
    props.store.noteFocusIntent();
    const id = reservationItemId(item);
    const source = await list.capture();
    if (!source?.stamp.live() || !source.ids.includes(id) || model.blocked()) return;
    try {
      await model.setReservation(reservationItemTarget(item), false);
      if (source.stamp.live() && !model.blocked() && list.indexOf(id) < 0) {
        restoreSource(source, id, 'cancel');
      }
    } catch {
      // The controller keeps the original uncertain target and its recovery state.
    }
  };
  const selectMode = (value: ReservationMode) => {
    props.store.noteFocusIntent();
    modeRefs.get(value)?.focus();
    mode.set(value);
  };
  effect(() => {
    void model.reservations.snapshot();
    if (!model.blocked()) rows.wake();
  });
  effect(() => {
    mode();
    rows.clear();
    if (!focus.active()) return;
    cleanup(afterPersonalLayout(focus, () => {
      if (list.anchor()) list.restoreAnchor();
      else list.list()?.scrollToOffset({ offset: 0, animated: false });
    }));
  });
  return {
    ...model,
    mode,
    items,
    active: focus.active,
    emptyMessage: () => model.emptyMessage(mode),
    register: rows.register,
    list: list.attach,
    modeRef: (value: ReservationMode, ref: ViewRef) => {
      modeRefs.set(value, ref);
      rows.wake();
    },
    modeButton: (value: ReservationMode) => modeRefs.get(value),
    noteFocusIntent: props.store.noteFocusIntent,
    refresh: () => {
      if (!focus.active()) return;
      props.store.noteFocusIntent();
      void model.refresh().catch(() => {});
    },
    openCalendar: () => {
      if (!focus.active()) return;
      props.store.noteFocusIntent();
      props.store.navigate('calendar');
      props.store.restoreFocus();
    },
    selectMode,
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
