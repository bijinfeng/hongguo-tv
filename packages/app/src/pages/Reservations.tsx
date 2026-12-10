import { Icon } from 'nsh-icon';
import {
  CardControl,
  Button,
  CardControls,
  ContentArrival,
  Cover,
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Notice,
  Skeleton,
  SkeletonRegion,
  UiText,
  controlMetrics,
  radius,
  space,
  tvFocusClass,
} from '@hongguo/ui';
import {
  List,
  View,
  cleanup,
  effect,
  fontScale,
  lifecycle,
  signal,
  type JSX,
  type ListRef,
  type ViewRef,
} from 'nsh';
import { ReservationNotice, sameReservationTarget } from '../ReservationAction';
import { PageScroll } from '../shell/PageScroll';
import { rowCoverSize, rowGap, rowTextGap } from '../business-row';
import { SignedOut } from '../SignedOut';
import { CalendarDays, ChevronRight, RefreshCw } from 'nsh-icon-lucide';

import type { ReservationItem } from '@hongguo/core-client';
import type { Store } from '../store';
import { reservationItemId, reservationPublishLabel } from './reservation-labels';

export { reservationItemId, reservationPublishLabel } from './reservation-labels';

type Mode = 'upcoming' | 'online';
type Action = 'open' | 'cancel';

export function Reservations(props: { store: Store }) {
  const desktop = props.store.target === 'desktop';
  const reservations = props.store.reservations;
  const mode = signal<Mode>('upcoming');
  const signedIn = () => props.store.account()?.logged_in === true;
  const scope = () =>
    JSON.stringify([props.store.account()?.owner_id, props.store.account()?.owner_epoch]);
  const active = () =>
    !disposed && props.store.activePage('reservations') && lifecycle() === 'active';
  const items = () =>
    (reservations.snapshot()?.items ?? []).filter((item) => item.online === (mode() === 'online'));
  const emptyMessage = () => {
    const status = mode() === 'online' ? '已上线' : '待上线';
    return reservations.stale() ? `上次读取时没有${status}预约。` : `暂无${status}的预约。`;
  };
  const openCalendar = () => {
    props.store.noteFocusIntent();
    props.store.navigate('calendar');
    props.store.restoreFocus();
  };
  let disposed = false;
  let generation = 0;
  let frame = 0;
  let list: ListRef | undefined;
  const modeRefs = new Map<Mode, ViewRef>();
  const refs = new Map<string, Set<ViewRef>>();
  const anchors = new Map<Mode, { id: string; offset: number }>();
  let waiting:
    | { id?: string; ids: string[]; kind: Action; scope: string; owns: () => boolean }
    | undefined;
  const guard = () => {
    const ownedScope = scope();
    const ownedGeneration = generation;
    const owns = props.store.focusGuard();
    return () => active() && scope() === ownedScope && generation === ownedGeneration && owns();
  };
  const restoreAnchor = () => {
    const anchor = anchors.get(mode());
    if (!active() || !anchor) return;
    const index = items().findIndex((item) => reservationItemId(item) === anchor.id);
    if (index >= 0) list?.scrollToIndex({ index, viewOffset: -anchor.offset, animated: false });
  };
  const reveal = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(async () => {
      const plan = waiting;
      if (!plan || !plan.owns() || plan.scope !== scope()) {
        waiting = undefined;
        return;
      }
      if (plan.id && !items().some((item) => reservationItemId(item) === plan.id)) {
        const index = Math.max(0, plan.ids.indexOf(plan.id));
        plan.id =
          [...plan.ids.slice(index), ...plan.ids.slice(0, index).reverse()].find((id) =>
            items().some((item) => reservationItemId(item) === id),
          ) ??
          (items()[0] && reservationItemId(items()[0]));
      }
      const item = items().find((item) => reservationItemId(item) === plan.id);
      if (plan.kind === 'open' && !item?.drama) plan.kind = 'cancel';
      if (plan.kind === 'cancel' && !item?.reservation_id) {
        if (item?.drama) plan.kind = 'open';
        else plan.id = undefined;
      }
      if (!plan.id) {
        waiting = undefined;
        modeRefs.get(mode())?.focus();
        return;
      }
      if (
        plan.kind === 'cancel' &&
        (reservations.loading() || reservations.busy() || reservations.stale())
      )
        return;
      const candidates = refs.get(`${plan.kind}:${plan.id}`);
      const viewport = await list?.measure();
      for (const ref of candidates ?? []) {
        const position = await ref.measure();
        if (
          !position ||
          !viewport ||
          position.bounds.size.width <= 0 ||
          position.bounds.size.height <= 0 ||
          position.pagePosition.y >= viewport.pagePosition.y + viewport.bounds.size.height ||
          position.pagePosition.y + position.bounds.size.height <= viewport.pagePosition.y
        )
          continue;
        if (waiting !== plan || !plan.owns() || plan.scope !== scope() || !candidates?.has(ref))
          return;
        waiting = undefined;
        ref.reveal({ vertical: 'nearest', horizontal: 'nearest', animated: false });
        ref.focus();
        return;
      }
    });
  };
  const register = (key: string, ref?: ViewRef, previous?: ViewRef) => {
    const candidates = refs.get(key) ?? new Set<ViewRef>();
    if (ref) candidates.add(ref);
    else if (previous) candidates.delete(previous);
    if (candidates.size) refs.set(key, candidates);
    else refs.delete(key);
    if (waiting && key === `${waiting.kind}:${waiting.id}`) reveal();
  };
  const capture = async () => {
    const owns = guard();
    const snapshot = reservations.snapshot();
    const ids = items().map(reservationItemId);
    const selected = mode();
    const position = await list?.measureScrollPosition();
    if (!owns() || snapshot !== reservations.snapshot()) return;
    const id = position && ids[position.index];
    if (id && position) anchors.set(selected, { id, offset: position.offset });
    const anchor = anchors.get(selected);
    return { ids, anchor: anchor && { ...anchor }, scope: scope(), generation, owns };
  };
  const restoreSource = (
    source: NonNullable<Awaited<ReturnType<typeof capture>>>,
    id: string,
    kind: Action,
  ) => {
    if (!active() || source.scope !== scope() || source.generation !== generation) return;
    const current = new Set(items().map(reservationItemId));
    const nearest = (key: string) => {
      const index = Math.max(0, source.ids.indexOf(key));
      return [...source.ids.slice(index), ...source.ids.slice(0, index).reverse()].find(
        (candidate) => current.has(candidate),
      );
    };
    const destination = nearest(id) ?? (items()[0] && reservationItemId(items()[0]));
    const anchorId = source.anchor && nearest(source.anchor.id);
    if (anchorId && source.anchor)
      anchors.set(mode(), { id: anchorId, offset: source.anchor.offset });
    else anchors.delete(mode());
    waiting = { id: destination, ids: source.ids, kind, scope: scope(), owns: guard() };
    restoreAnchor();
    reveal();
  };
  const openDetail = async (item: ReservationItem) => {
    if (!active() || !item.online || !item.drama) return;
    props.store.noteFocusIntent();
    const source = await capture();
    if (!source?.owns()) return;
    let returned = false;
    props.store.open(item.drama, () => {
      if (returned) return;
      returned = true;
      restoreSource(source, reservationItemId(item), 'open');
    });
  };
  const cancel = async (item: ReservationItem) => {
    if (
      !active() ||
      !item.reservation_id ||
      !reservations.snapshot() ||
      reservations.loading() ||
      reservations.busy() ||
      reservations.stale()
    )
      return;
    props.store.noteFocusIntent();
    const source = await capture();
    if (!source?.owns()) return;
    try {
      await reservations.set({ kind: 'item', id: item.reservation_id }, false);
      if (
        source.owns() &&
        !items().some((row) => reservationItemId(row) === reservationItemId(item))
      )
        restoreSource(source, reservationItemId(item), 'cancel');
    } catch {
      // The controller keeps the original uncertain target and its recovery state.
    }
  };
  let previousScope = scope();
  let previousMode = mode();
  let wasActive = false;
  effect(() => {
    const blocked = reservations.loading() || reservations.busy() || reservations.stale();
    void reservations.snapshot();
    if (waiting && !blocked) reveal();
  });
  effect(() => {
    const nextScope = scope();
    const nextMode = mode();
    const changed = nextScope !== previousScope;
    const modeChanged = nextMode !== previousMode;
    if (changed || modeChanged || lifecycle() !== 'active') {
      previousScope = nextScope;
      previousMode = nextMode;
      generation++;
      waiting = undefined;
      if (changed) anchors.clear();
      cancelAnimationFrame(frame);
    }
    const nextActive = active();
    if (nextActive && props.store.target === 'tv') {
      const primary = modeRefs.get(nextMode);
      if (primary) props.store.primaryRef('reservations', primary);
    }
    if (!nextActive) {
      waiting = undefined;
      cancelAnimationFrame(frame);
    } else if (!wasActive || modeChanged) {
      const owns = guard();
      frame = requestAnimationFrame(() => {
        if (!owns()) return;
        if (anchors.has(nextMode)) restoreAnchor();
        else list?.scrollToOffset({ offset: 0, animated: false });
      });
    }
    wasActive = nextActive;
  });
  cleanup(() => {
    disposed = true;
    cancelAnimationFrame(frame);
    refs.clear();
  });
  return (
    <PageScroll
      target={props.store.target}
      testID="reservations-page"
      top={24}
      gap={space(desktop ? 'md' : 'xs')}
      onScrollSettled={capture}
    >
      <View
        class="flex-row flex-wrap items-center justify-between"
        style={{ gap: space(desktop ? 'md' : 'xs') }}
      >
        <UiText role="page">预约</UiText>
        <Button
          variant="outline"
          class={desktop ? undefined : tvFocusClass('action')}
          testID="reservations-refresh"
          loading={reservations.loading()}
          disabled={!signedIn() || !active() || reservations.mutation()?.state === 'pending'}
          onPress={() => {
            if (active()) {
              props.store.noteFocusIntent();
              void reservations.refresh().catch(() => {});
            }
          }}
          accessibilityLabel="刷新"
        >
          <Icon icon={RefreshCw} size={controlMetrics('md').iconSize} />
          {'刷新'}
        </Button>
      </View>
      <View
        class={desktop ? 'self-start rounded-lg bg-muted/50' : undefined}
        style={desktop ? { padding: space('xxs') } : undefined}
      >
        <CardControls
          label="预约状态"
          onNavigate={props.store.noteFocusIntent}
          gap={space(desktop ? 'xxs' : 'sm')}
        >
          <Each of={['upcoming', 'online'] as Mode[]} key={(value) => value}>
            {(value) => (
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant={desktop ? (mode() === value() ? 'secondary' : 'ghost') : 'outline'}
                    size={desktop ? 'sm' : undefined}
                    class={desktop ? undefined : tvFocusClass('chip')}

                    selected={mode() === value()}
                    testID={`reservations-mode-${value()}`}

                    onPress={() => {
                      props.store.noteFocusIntent();
                      modeRefs.get(value())?.focus();
                      mode.set(value());
                    }}
                    accessibilityLabel={value() === 'online' ? '已上线' : '待上线'}
                    ref={(controlNode) => {
                      control.ref(controlNode);
                      modeRefs.set(value(), controlNode);
                      if (!desktop && mode() === value())
                        props.store.primaryRef('reservations', controlNode);
                    }}
                    onFocus={() => {
                      control.onFocus();
                    }}
                    onBlur={() => {
                      control.onBlur();
                    }}
                  >
                    {value() === 'online' ? '已上线' : '待上线'}
                  </Button>
                )}
              />
            )}
          </Each>
        </CardControls>
      </View>
      <If when={!signedIn()}>
        <View class="rounded-xl bg-muted/30">
          <SignedOut
            store={props.store}
            testID="reservations-signed-out"
            subject="reservations"
            benefit="在未上线的剧集上点「预约」，上线时会提醒你。"
          />
        </View>
      </If>
      <ReservationNotice
        store={props.store}
        active={active()}
        testID="reservations-state"
        showInitialLoading={!desktop}
      />
      {/* First load: the row geometry it is about to replace, so nothing jumps when data lands. */}
      <If when={signedIn() && reservations.loading() && !reservations.snapshot()}>
        <SkeletonRegion
          label="正在读取预约"
          testID="reservations-pending"
          class="flex-col"
          style={{ gap: space('sm'), paddingVertical: desktop ? space('xs') : undefined }}
        >
          <Each of={[0, 1, 2]}>
            {() => (
              <ReservationRowFrame desktop={desktop} skeleton>
                <Skeleton
                  style={{
                    ...rowCoverSize(desktop ? 'compact' : 'row', !desktop),
                    borderRadius: desktop ? radius('xl') : undefined,
                  }}
                />
                <View class="flex-1" style={{ gap: space('xs') }}>
                  <Skeleton style={{ width: '40%', height: 16 }} />
                  <Skeleton style={{ width: '26%', height: 12 }} />
                </View>
              </ReservationRowFrame>
            )}
          </Each>
        </SkeletonRegion>
      </If>
      <If when={signedIn() && reservations.snapshot() && !items().length}>
        <If
          when={desktop}
          else={
            <>
              <Notice message={emptyMessage()} />
              <View class="self-start">
                <Button
                  variant="outline"
                  class={tvFocusClass('action')}
                  testID="reservations-empty-calendar"
                  onPress={openCalendar}
                  accessibilityLabel="去上新日历"
                >
                  {'去上新日历'}
                </Button>
              </View>
            </>
          }
        >
          <View class="rounded-xl bg-muted/30">
            <Empty testID="reservations-empty">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Icon icon={CalendarDays} />
                </EmptyMedia>
                <EmptyTitle>{emptyMessage()}</EmptyTitle>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  variant="outline"
                  testID="reservations-empty-calendar"
                  onPress={openCalendar}
                  accessibilityLabel="去上新日历"
                >
                  {'去上新日历'}
                </Button>
              </EmptyContent>
            </Empty>
          </View>
        </If>
      </If>
      <If when={signedIn() && reservations.snapshot()}>
        <ContentArrival class="flex-1">
          <List
            ref={(ref) => {
              list = ref;
            }}
            testID="reservations-list"
            viewport={props.store.target === 'tv' ? 'own' : 'parent'}
            each={items()}
            keyExtractor={reservationItemId}
            estimatedItemSize={
              desktop ? rowCoverSize('compact', false).height + 2 * space('sm') : 120 * fontScale()
            }
            class={props.store.target === 'tv' ? 'flex-1' : 'w-full'}
            contentStyle={{
              paddingVertical: space('xs'),
              paddingHorizontal: desktop ? undefined : space('xs'),
              gap: space('sm'),
            }}
            onLayout={() => {
              if (waiting) reveal();
            }}
            onScroll={
              desktop
                ? undefined
                : () => {
                    if (active()) void capture();
                  }
            }
          >
            {(item) => (
              <ReservationRow
                item={item()}
                store={props.store}
                register={register}
                open={() => void openDetail(item())}
                cancel={() => void cancel(item())}
              />
            )}
          </List>
        </ContentArrival>
      </If>
    </PageScroll>
  );
}

function ReservationRowFrame(props: {
  desktop: boolean;
  children: JSX.Element;
  testID?: string;
  skeleton?: boolean;
}) {
  return (
    <View
      testID={props.testID}
      accessibilityElementsHidden={props.skeleton}
      class={
        props.desktop
          ? 'flex-row items-center rounded-xl bg-muted/30'
          : 'flex-row flex-wrap items-center rounded-xl bg-muted/30'
      }
      style={{
        gap: props.desktop ? space('md') : rowGap('row', true),
        paddingHorizontal: space(props.desktop ? 'md' : 'sm'),
        paddingVertical: props.desktop || props.skeleton ? space('sm') : rowGap('row', true),
      }}
    >
      {props.children}
    </View>
  );
}

function ReservationRow(props: {
  item: ReservationItem;
  store: Store;
  register: (key: string, ref?: ViewRef, previous?: ViewRef) => void;
  open: () => void;
  cancel: () => void;
}) {
  const desktop = props.store.target === 'desktop';
  const references = new Map<Action, ViewRef>();
  const title = () => props.item.title || props.item.drama?.title || '内容暂不可用';
  const pending = () =>
    sameReservationTarget(props.store.reservations.mutation()?.target, {
      kind: 'item',
      id: props.item.reservation_id ?? '',
    }) && props.store.reservations.mutation()?.state === 'pending';
  effect(() => {
    const id = reservationItemId(props.item);
    for (const [kind, ref] of references) props.register(`${kind}:${id}`, ref);
    cleanup(() => {
      for (const [kind, ref] of references) props.register(`${kind}:${id}`, undefined, ref);
    });
  });
  const register = (kind: Action, ref: ViewRef) => {
    references.set(kind, ref);
    props.register(`${kind}:${reservationItemId(props.item)}`, ref);
  };
  return (
    <ReservationRowFrame
      testID={`reservations-row-${reservationItemId(props.item)}`}
      desktop={desktop}
    >
      <View class="shrink-0" style={rowCoverSize(desktop ? 'compact' : 'row', !desktop)}>
        <Cover
          src={props.item.cover_fallback || props.item.cover}
          title={title()}
          class="w-full h-full"
          compactPlaceholder={desktop}
        />
      </View>
      <View
        class={desktop ? 'flex-1 min-w-0 flex-row flex-wrap items-center' : 'flex-1 min-w-0'}
        style={{ gap: desktop ? space('sm') : rowTextGap(true) }}
      >
        <View
          class={desktop ? 'min-w-0 grow shrink basis-48' : undefined}
          style={{ gap: desktop ? space('xxs') : rowTextGap(true) }}
        >
          <UiText role="content-title">{title()}</UiText>
          <If when={reservationPublishLabel(props.item)}>
            <UiText role={desktop ? 'meta' : 'body'} tone="muted">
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
          <If when={desktop && !props.item.reservation_id}>
            <UiText role="meta" tone="muted">
              暂时无法取消预约
            </UiText>
          </If>
        </View>
        <If when={!desktop || props.item.reservation_id || (props.item.online && props.item.drama)}>
          <CardControls
            label={`${title()}的预约操作`}
            onNavigate={props.store.noteFocusIntent}
            class={desktop ? 'flex-wrap max-w-full' : 'flex-wrap'}
          >
            <If when={props.item.online && props.item.drama}>
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant={desktop ? 'ghost' : 'outline'}
                    size={desktop ? 'sm' : undefined}
                    class={desktop ? undefined : tvFocusClass('action')}

                    testID={`reservations-open-${reservationItemId(props.item)}`}

                    onPress={props.open}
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
                    <If when={desktop}>
                      <Icon icon={ChevronRight} />
                    </If>
                  </Button>
                )}
              />
            </If>
            <If when={props.item.reservation_id}>
              <CardControl
                enabled={() =>
                  !(
                    props.store.reservations.loading() ||
                    props.store.reservations.busy() ||
                    props.store.reservations.stale()
                  )
                }
                render={(control) => (
                  <Button
                    variant="outline"
                    size={desktop ? 'sm' : undefined}
                    class={desktop ? undefined : tvFocusClass('action')}

                    testID={`reservations-cancel-${reservationItemId(props.item)}`}

                    loading={pending()}
                    disabled={
                      props.store.reservations.loading() ||
                      props.store.reservations.busy() ||
                      props.store.reservations.stale()
                    }
                    onPress={props.cancel}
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
        <If when={!desktop && !props.item.reservation_id}>
          <UiText role="meta" tone="muted">
            暂时无法取消预约
          </UiText>
        </If>
      </View>
    </ReservationRowFrame>
  );
}
