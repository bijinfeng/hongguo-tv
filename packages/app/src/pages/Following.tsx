import { Icon } from 'nsh-icon';
import {
  CardControl,
  Button,
  CardControls,
  ContentArrival,
  Cover,
  Empty,
  Skeleton,
  SkeletonRegion,
  UiText,
  radius,
  space,
} from '@hongguo/ui';
import {
  List,
  View,
  cleanup,
  effect,
  fontScale,
  lifecycle,
  type JSX,
  type ListRef,
  type ViewRef,
} from 'nsh';
import { FollowNotice } from '../FollowAction';
import { SignedOut } from '../SignedOut';
import { PageScroll } from '../shell/PageScroll';
import { rowCoverSize, rowTextGap } from '../business-row';
import { Bell, ChevronRight, RefreshCw } from 'nsh-icon-lucide';

import type { FollowItem } from '@hongguo/core-client';
import type { Store } from '../store';

/** These labels are remote observations, never local playback checkpoints or inferred schedules. */
export function followCaption(item: FollowItem): string {
  return [
    item.series_status === 'ended' ? '已完结' : item.series_status === 'ongoing' ? '连载中' : '',
    item.show_update_frequency,
    item.latest_watched_episode ? `上次看到第 ${item.latest_watched_episode} 集` : '',
    item.has_watched_latest_episode === true ? '已看到最新集' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export function Following(props: { store: Store }) {
  const desktop = props.store.target === 'desktop';
  const follow = props.store.follow;
  const signedIn = () => props.store.account()?.logged_in === true;
  const scope = () =>
    JSON.stringify([props.store.account()?.owner_id, props.store.account()?.owner_epoch]);
  const active = () => !disposed && props.store.activePage('following') && lifecycle() === 'active';
  const items = () => follow.snapshot()?.items ?? [];
  let disposed = false;
  let generation = 0;
  let frame = 0;
  let list: ListRef | undefined;
  let refreshRef: ViewRef | undefined;
  let emptyRef: ViewRef | undefined;
  let anchor: { id: string; offset: number } | undefined;
  const refs = new Map<string, Set<ViewRef>>();
  let waiting:
    | { id?: string; ids: string[]; kind: 'open' | 'cancel'; scope: string; owns: () => boolean }
    | undefined;
  const guard = () => {
    const ownedScope = scope();
    const ownedGeneration = generation;
    const owns = props.store.focusGuard();
    return () => active() && scope() === ownedScope && generation === ownedGeneration && owns();
  };
  const restoreAnchor = () => {
    if (!active() || !anchor) return;
    const index = items().findIndex((item) => item.series_id === anchor!.id);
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
      if (plan.id && !items().some((item) => item.series_id === plan.id)) {
        const index = Math.max(0, plan.ids.indexOf(plan.id));
        plan.id =
          [...plan.ids.slice(index), ...plan.ids.slice(0, index).reverse()].find((id) =>
            items().some((item) => item.series_id === id),
          ) ?? items()[0]?.series_id;
      }
      if (plan.kind === 'open' && !items().find((item) => item.series_id === plan.id)?.drama)
        plan.kind = 'cancel';
      if (plan.kind === 'cancel' && (follow.busy() || follow.stale())) return;
      if (!plan.id) {
        waiting = undefined;
        (items().length ? refreshRef : emptyRef)?.focus();
        return;
      }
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
  /** The first row's action takes the entry target once rows exist; re-read on every data change. */
  const claimEntry = () => {
    if (props.store.target !== 'tv' || !active()) return;
    const first = items()[0];
    if (!first) return;
    const candidates = refs.get(`${first.drama ? 'open' : 'cancel'}:${first.series_id}`);
    const primary = candidates?.values().next().value;
    if (!primary) return;
    props.store.primaryRef('following', primary);
    // The pending entry plan is consumed once, and rows register after mount: telling the store the
    // target is ready here is what actually moves focus onto it.
    props.store.primaryReady('following');
  };
  const register = (key: string, ref?: ViewRef, previous?: ViewRef) => {
    const candidates = refs.get(key) ?? new Set<ViewRef>();
    if (ref) candidates.add(ref);
    else if (previous) candidates.delete(previous);
    if (candidates.size) refs.set(key, candidates);
    else refs.delete(key);
    if (waiting && key === `${waiting.kind}:${waiting.id}`) reveal();
    // The effect above reacts to data, but a ref registering is not reactive: when a row's action
    // arrives after its data, this is what retries the entry claim for that first row.
    if (ref && items().length) claimEntry();
  };
  const capture = async () => {
    const owns = guard();
    const snapshot = follow.snapshot();
    const ids = items().map((item) => item.series_id);
    const position = await list?.measureScrollPosition();
    if (!owns() || snapshot !== follow.snapshot()) return;
    const id = position && ids[position.index];
    if (id && position) anchor = { id, offset: position.offset };
    return { ids, anchor: anchor && { ...anchor }, scope: scope(), generation, owns };
  };
  const restoreSource = (
    source: NonNullable<Awaited<ReturnType<typeof capture>>>,
    id: string,
    kind: 'open' | 'cancel',
  ) => {
    if (!active() || source.scope !== scope() || source.generation !== generation) return;
    const current = new Set(items().map((item) => item.series_id));
    const nearest = (key: string) => {
      const index = Math.max(0, source.ids.indexOf(key));
      return [...source.ids.slice(index), ...source.ids.slice(0, index).reverse()].find(
        (candidate) => current.has(candidate),
      );
    };
    const destination = nearest(id) ?? items()[0]?.series_id;
    const anchorId = source.anchor && nearest(source.anchor.id);
    anchor = anchorId && source.anchor ? { id: anchorId, offset: source.anchor.offset } : undefined;
    const owns = guard();
    restoreAnchor();
    const item = items().find((item) => item.series_id === destination);
    waiting = {
      id: destination,
      ids: source.ids,
      kind: kind === 'open' && item?.drama ? 'open' : 'cancel',
      scope: scope(),
      owns,
    };
    reveal();
  };
  const openDetail = async (item: FollowItem) => {
    if (!active() || !item.drama) return;
    props.store.noteFocusIntent();
    const source = await capture();
    if (!source?.owns()) return;
    let returned = false;
    props.store.open(item.drama, () => {
      if (returned) return;
      returned = true;
      restoreSource(source, item.series_id, 'open');
    });
  };
  const cancel = async (item: FollowItem) => {
    if (!active() || follow.busy() || follow.stale()) return;
    props.store.noteFocusIntent();
    const source = await capture();
    if (!source?.owns()) return;
    try {
      await follow.set(item.series_id, false);
      if (source.owns() && !items().some((current) => current.series_id === item.series_id))
        restoreSource(source, item.series_id, 'cancel');
    } catch {
      // The shared controller retains errors and the original uncertain target.
    }
  };
  let previousScope = scope();
  let wasActive = false;
  /** Entry focus: the first row's own action, or the empty state's recovery action. Signed out
   * the page holds nothing focusable, so the rail entry keeps the focus it already had. */
  effect(() => {
    if (props.store.target !== 'tv' || !active()) return;
    if (follow.loading() || follow.mutation()?.state === 'pending') return;
    if (items().length) {
      claimEntry();
      return;
    }
    if (!signedIn() || !emptyRef) return;
    props.store.primaryRef('following', emptyRef);
    props.store.primaryReady('following');
  });
  effect(() => {
    const blocked = follow.busy() || follow.stale();
    void follow.snapshot();
    if (waiting && !blocked) reveal();
  });
  effect(() => {
    const nextScope = scope();
    const changed = nextScope !== previousScope;
    if (changed || lifecycle() !== 'active') {
      previousScope = nextScope;
      generation++;
      waiting = undefined;
      if (changed) anchor = undefined;
      cancelAnimationFrame(frame);
    }
    const nextActive = active();
    if (!nextActive) {
      waiting = undefined;
      cancelAnimationFrame(frame);
    } else if (!wasActive) {
      const owns = guard();
      frame = requestAnimationFrame(() => {
        if (owns()) restoreAnchor();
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
      testID="following-page"
      top={24}
      gap={props.store.target === 'tv' ? space('xs') : space('md')}
      onScrollSettled={capture}
    >
      <View
        class="flex-row flex-wrap items-center justify-between"
        style={{ gap: props.store.target === 'tv' ? space('xs') : space('md') }}
      >
        <If when={desktop}>
          <UiText role="page">追更</UiText>
        </If>
        {/* Refresh exists to re-read the follow list; signed out there is nothing to re-read, and a
            permanently disabled button next to the page's one real action only competes with it. */}
        <If when={signedIn()}>
          <Button
            variant="outline"

            testID="following-refresh"

            loading={follow.loading()}
            disabled={!active() || follow.mutation()?.state === 'pending'}
            ref={(ref) => {
              refreshRef = ref;
              if (props.store.target === 'tv') props.store.primaryRef('following', ref);
            }}
            onPress={() => {
              if (active()) {
                props.store.noteFocusIntent();
                void follow.refresh().catch(() => {});
              }
            }}
            accessibilityLabel="刷新"
          >
            <Icon icon={RefreshCw} />
            {'刷新'}
          </Button>
        </If>
      </View>
      <If when={!signedIn()}>
        <View class={desktop ? 'rounded-xl bg-muted/30' : undefined}>
          <SignedOut
            testID="following-signed-out"
            subject="following"
            benefit="在详情页点「追更」，就能在这里查看更新。"
          />
        </View>
      </If>
      <FollowNotice
        store={props.store}
        active={active()}
        testID="following-state"
        showInitialLoading={!desktop}
      />
      {/* First load: the row geometry it is about to replace, so nothing jumps when data lands.
          Without this the page is blank between mount and the first snapshot. */}
      <If when={signedIn() && follow.loading() && !follow.snapshot()}>
        <SkeletonRegion
          label="正在读取追更"
          testID="following-pending"
          class="flex-col"
          style={{ gap: space('sm'), paddingVertical: desktop ? space('xs') : undefined }}
        >
          <Each of={[0, 1, 2]}>
            {() => (
              <FollowRowFrame desktop={desktop} skeleton>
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
              </FollowRowFrame>
            )}
          </Each>
        </SkeletonRegion>
      </If>
      <If when={signedIn() && follow.snapshot() && !items().length}>
        <View class={desktop ? 'rounded-xl bg-muted/30' : undefined}>
          <Empty
            testID="following-empty"
            icon={Bell}
            title={follow.stale() ? '上次读取时没有追更' : '还没有追更的剧'}
            description="在详情页点「追更」，就能在这里查看更新。"
            action={{
              label: '去找剧',
              testID: 'following-empty-discover',
              buttonRef: (ref) => {
                emptyRef = ref;
              },
              onPress: () => {
                props.store.noteFocusIntent();
                props.store.navigate('discover');
                props.store.restoreFocus();
              },
            }}
          />
        </View>
      </If>
      <If when={signedIn() && follow.snapshot()}>
        <ContentArrival class="flex-1">
          <List
            ref={(ref) => {
              list = ref;
            }}
            testID="following-list"
            viewport={props.store.target === 'tv' ? 'own' : 'parent'}
            each={items()}
            keyExtractor={(item) => item.series_id}
            estimatedItemSize={
              desktop ? rowCoverSize('compact', false).height + 2 * space('sm') : 114 * fontScale()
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
              <FollowRow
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

function FollowRowFrame(props: {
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
          : 'flex-row flex-wrap items-center border-b border-border'
      }
      style={{
        gap: props.desktop ? space('md') : space('sm'),
        paddingHorizontal: props.desktop ? space('md') : undefined,
        paddingVertical: space('sm'),
      }}
    >
      {props.children}
    </View>
  );
}

function FollowRow(props: {
  item: FollowItem;
  store: Store;
  register: (key: string, ref?: ViewRef, previous?: ViewRef) => void;
  open: () => void;
  cancel: () => void;
}) {
  const desktop = props.store.target === 'desktop';
  const references = new Map<'open' | 'cancel', ViewRef>();
  const title = () => props.item.drama?.title || '内容暂不可用';
  const pending = () =>
    props.store.follow.mutation()?.series_id === props.item.series_id &&
    props.store.follow.mutation()?.state === 'pending';
  effect(() => {
    const id = props.item.series_id;
    for (const [kind, ref] of references) props.register(`${kind}:${id}`, ref);
    cleanup(() => {
      for (const [kind, ref] of references) props.register(`${kind}:${id}`, undefined, ref);
    });
  });
  const register = (kind: 'open' | 'cancel', ref: ViewRef) => {
    references.set(kind, ref);
    props.register(`${kind}:${props.item.series_id}`, ref);
  };
  return (
    <FollowRowFrame desktop={desktop} testID={`following-row-${props.item.series_id}`}>
      <If when={desktop || props.item.drama}>
        <View style={rowCoverSize(desktop ? 'compact' : 'row', !desktop)}>
          <Cover
            src={props.item.drama?.cover_fallback || props.item.drama?.cover}
            title={title()}
            class="w-full h-full"
            compactPlaceholder={desktop}
          />
        </View>
      </If>
      <View
        class={desktop ? 'flex-1 min-w-0 flex-row flex-wrap items-center' : 'flex-1 min-w-0'}
        style={{ gap: desktop ? space('xs') : rowTextGap(true) }}
      >
        <View
          class={desktop ? 'min-w-0 grow shrink basis-48' : undefined}
          style={{ gap: desktop ? space('xxs') : rowTextGap(true) }}
        >
          <UiText role="content-title">{title()}</UiText>
          <If when={followCaption(props.item)}>
            <UiText role={desktop ? 'meta' : 'body'} tone="muted">
              {followCaption(props.item)}
            </UiText>
          </If>
        </View>
        <CardControls
          label={`${title()}的追更操作`}
          onNavigate={props.store.noteFocusIntent}
          class={desktop ? 'flex-wrap max-w-full' : 'flex-wrap'}
        >
          <If when={props.item.drama}>
            <CardControl
              enabled={() => true}
              render={(control) => (
                <Button
                  variant={desktop ? 'ghost' : 'outline'}
                  size={desktop ? 'sm' : undefined}

                  testID={`following-open-${props.item.series_id}`}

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
          <CardControl
            enabled={() => !(props.store.follow.busy() || props.store.follow.stale())}
            render={(control) => (
              <Button
                variant="outline"
                size={desktop ? 'sm' : undefined}

                testID={`following-cancel-${props.item.series_id}`}

                loading={pending()}
                disabled={props.store.follow.busy() || props.store.follow.stale()}
                onPress={props.cancel}
                accessibilityLabel={`取消追更${title()}`}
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
                {'取消追更'}
              </Button>
            )}
          />
        </CardControls>
      </View>
    </FollowRowFrame>
  );
}
