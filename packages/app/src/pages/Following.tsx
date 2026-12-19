import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import {
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Skeleton,
} from 'nsh-longbridge';
import { focusClass, SkeletonRegion, space } from '../../../ui/src/index';
import { cleanup, effect, View, type ViewProps, type ViewRef } from 'nsh';
import { Bell } from 'nsh-icon-lucide';

import type { FollowItem } from '../../../core-client/src/index';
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

export { followCaption } from './following-caption';

export type FollowingRegister = PersonalRowRegister;

type Action = 'open' | 'cancel';

/** One following page's view state; membership and writes stay with the follow controller. */
export function createFollowingPageState(props: { store: Store }) {
  const follow = props.store.follow;
  const signedIn = () => props.store.account()?.logged_in === true;
  const items = () => follow.snapshot()?.items ?? [];
  const focus = createPersonalPageFocus({
    scope: () => personalAccountScope(props.store.account()),
    present: () => props.store.activePage('following'),
    intent: props.store.focusGuard,
  });
  const list = createPersonalList({
    focus,
    items,
    id: (item) => item.series_id,
    snapshot: follow.snapshot,
  });
  const rows = createPersonalRowFocus(list.list);
  let refreshRef: ViewRef | undefined;
  let emptyRef: ViewRef | undefined;
  const blocked = () => follow.busy() || follow.stale();
  const restoreSource = (source: PersonalListSource, id: string, kind: Action) => {
    if (!focus.active() || !source.stamp.current()) return;
    const stamp = focus.stamp();
    list.restoreSource(source);
    rows.queue(stamp.live, () => {
      const destination = list.destination(source.ids, id);
      if (!destination) return { ref: items().length ? refreshRef : emptyRef };
      const item = items()[list.indexOf(destination)];
      const action = kind === 'open' && item?.drama ? 'open' : 'cancel';
      if (action === 'cancel' && blocked()) return;
      return { row: `${action}:${destination}`, align: 'nearest' };
    });
  };
  const openDetail = async (item: FollowItem) => {
    if (!focus.active() || !item.drama) return;
    props.store.noteFocusIntent();
    const source = await list.capture();
    if (!source?.stamp.live() || !source.ids.includes(item.series_id)) return;
    let returned = false;
    props.store.open(item.drama, () => {
      if (returned) return;
      returned = true;
      restoreSource(source, item.series_id, 'open');
    });
  };
  const cancel = async (item: FollowItem) => {
    if (!focus.active() || blocked()) return;
    props.store.noteFocusIntent();
    const source = await list.capture();
    if (!source?.stamp.live() || !source.ids.includes(item.series_id) || blocked()) return;
    try {
      await follow.set(item.series_id, false);
      if (source.stamp.live() && !blocked() && list.indexOf(item.series_id) < 0) {
        restoreSource(source, item.series_id, 'cancel');
      }
    } catch {
      // The shared controller retains errors and the original uncertain target.
    }
  };
  const refresh = () => {
    if (focus.active()) {
      props.store.noteFocusIntent();
      void follow.refresh().catch(() => {});
    }
  };
  const discover = () => {
    props.store.noteFocusIntent();
    props.store.navigate('discover');
    props.store.restoreFocus();
  };
  effect(() => {
    void follow.snapshot();
    if (!blocked()) rows.wake();
  });
  effect(() => {
    if (focus.active()) cleanup(afterPersonalLayout(focus, () => list.restoreAnchor()));
    else rows.clear();
  });
  return {
    follow,
    items,
    signedIn,
    active: focus.active,
    blocked,
    /** The series' write is in flight, so its row shows the waiting action. */
    pending: (seriesId: string) =>
      follow.mutation()?.series_id === seriesId && follow.mutation()?.state === 'pending',
    mutationPending: () => follow.mutation()?.state === 'pending',
    register: rows.register,
    /** The action a remote lands on for a row: the first cell that registered its key. */
    rowRef: rows.first,
    list: list.attach,
    refreshRef: (ref: ViewRef) => {
      refreshRef = ref;
      rows.wake();
    },
    emptyRef: (ref: ViewRef) => {
      emptyRef = ref;
      rows.wake();
    },
    recoveryRef: () => emptyRef,
    noteFocusIntent: props.store.noteFocusIntent,
    refresh,
    discover,
    openDetail,
    cancel,
    capture: list.remember,
    onLayout: rows.wake,
  };
}

export type FollowingPageState = ReturnType<typeof createFollowingPageState>;

export function followRowActions(props: { item: FollowItem; register: FollowingRegister }) {
  return createPersonalRowActions<Action>({
    kinds: ['open', 'cancel'],
    id: () => props.item.series_id,
    available: (kind) => kind === 'cancel' || !!props.item.drama,
    register: props.register,
  });
}

/** First load uses the row geometry supplied by the page that owns the viewport. */
export function FollowingSkeleton(props: {
  frame: BusinessRowLayout;
  cover: ViewProps['style'];
  paddingVertical?: number;
  columns?: number;
  gap?: number;
}) {
  return (
    <SkeletonRegion
      label={t('following.loading')}
      testID='following-pending'
      class={props.columns && props.columns > 1 ? 'flex-row flex-wrap' : 'flex-col'}
      style={{ gap: props.gap ?? space('sm'), paddingVertical: props.paddingVertical }}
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

/** Signed in with nothing followed: the page's one action returns the reader to discovery. */
export function FollowingEmpty(props: {
  page: FollowingPageState;
  layout?: 'inline';
  actionSize?: 'lg';
}) {
  return (
    <View class='rounded-xl bg-surface-subtle'>
      <Empty
        testID='following-empty'
        class={props.layout === 'inline' ? 'flex-row flex-wrap justify-between' : undefined}
        style={props.layout === 'inline' ? { padding: space('lg'), gap: space('md') } : undefined}
      >
        <EmptyHeader
          class={props.layout === 'inline' ? 'items-start flex-1 min-w-0 max-w-none' : undefined}
        >
          <If when={props.layout !== 'inline'}>
            <EmptyMedia variant='icon'>
              <Icon icon={Bell} />
            </EmptyMedia>
          </If>
          <EmptyTitle class={props.layout === 'inline' ? 'text-left' : undefined}>
            {t(props.page.follow.stale() ? 'following.empty.stale' : 'following.empty.none')}
          </EmptyTitle>
          <EmptyDescription class={props.layout === 'inline' ? 'text-left' : undefined}>
            {t('following.benefit')}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent class={props.layout === 'inline' ? 'w-auto shrink-0' : undefined}>
          <Button
            variant='outline'
            size={props.actionSize}
            testID='following-empty-discover'
            class={focusClass()}
            ref={props.page.emptyRef}
            onPress={props.page.discover}
            accessibilityLabel={t('library.action.browse')}
          >
            {t('library.action.browse')}
          </Button>
        </EmptyContent>
      </Empty>
    </View>
  );
}
