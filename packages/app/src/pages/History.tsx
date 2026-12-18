import { Icon } from 'nsh-icon';
import {
  Badge,
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
} from 'nsh-longbridge';
import {
  ConfirmDialog,
  MediaProgress,
  Notice,
  ProviderBadge,
  SkeletonRegion,
  SourceFocus,
  UiText,
  space,
} from '@hongguo/ui';
import { Card, CardContent, Checkbox } from 'nsh-longbridge';
import {
  View,
  cleanup,
  computed,
  effect,
  linkedSignal,
  signal,
  untracked,
  type JSX,
  type Signal,
  type ViewProps,
  type ViewRef,
} from 'nsh';
import { Heart, History as HistoryIcon } from 'nsh-icon-lucide';
import { historyProgress, playbackTime } from '../format';
import { errorMessage } from '../error-messages';

import type { FavoriteEntry, Library, LibraryKind } from '@hongguo/core-client';
import type { Store } from '../store';
import {
  afterPersonalLayout,
  createPersonalList,
  createPersonalPageFocus,
  createPersonalRowFocus,
  personalAccountScope,
  type BusinessRowLayout,
  type PersonalPageFocus,
  type PersonalRowRegister,
} from '../business-row';
import { scrollToAnchor } from './personal-list';
import { dramaIdentity } from '../content-identity';
import { libraryProviderView } from '../library-providers';

type Entry = Library['entries'][number];
export type LibraryItem = Entry | FavoriteEntry;
export const libraryIdentity = (entry: LibraryItem) => dramaIdentity(entry.drama);
/** The row identity carried by a focus key such as `detail:hongguo:123`. */
const rowKeyIdentity = (key: string) => {
  const separator = key.indexOf(':');
  if (separator < 0) return '';
  const prefix = key.slice(0, separator);
  return prefix === 'detail' || prefix === 'remove' || prefix === 'select'
    ? key.slice(separator + 1)
    : '';
};
/** Legacy hongguo rows keep their old IDs; another source qualifies the same native ID. */
export const historyItemTestID = (entry: LibraryItem, prefix = 'history') => {
  const provider = entry.drama.provider_id ?? 'hongguo';
  return provider === 'hongguo'
    ? `${prefix}-${entry.drama.series_id}`
    : `${prefix}-${provider}-${entry.drama.series_id}`;
};
export const historyLabel = (entry: LibraryItem) =>
  'favorite_at' in entry
    ? `${entry.drama.title} · 收藏`
    : `${entry.drama.title}${(entry.episode ?? 0) > 0 ? ` · 第 ${entry.episode} 集` : ''} · ${entry.completed ? '本集已看完' : playbackTime(entry.position)}`;

/** The two groups the page splits a reader's library into. */
export const libraryTabs = [
  { value: 'history', title: '观看记录' },
  { value: 'favorites', title: '收藏' },
];

export function LibraryStatus(props: {
  store: Store;
  kind?: LibraryKind;
  emptyRef?: (ref: ViewRef) => void;
  frame: BusinessRowLayout;
  cover: ViewProps['style'];
  hasItems?: () => boolean;
  filtered?: boolean;
}) {
  const favorites = () => props.kind === 'favorites';
  const empty = () =>
    !(
      props.hasItems?.() ?? (favorites() ? props.store.favorites() : props.store.entries()).length
    ) && props.store.library.state() === 'ready';
  return (
    <If when={props.store.library.loading() || props.store.library.error() || empty()}>
      <View class="gap-3">
        <If when={props.store.library.loading()}>
          {/* Record rows keep their own geometry: cover, title, one meta line. */}
          <SkeletonRegion
            label={favorites() ? '正在读取收藏' : '正在读取观看记录'}
            testID="library-pending"
            class="flex-col"
            style={{ gap: space('sm') }}
          >
            <Each of={[0, 1, 2]}>
              {() => (
                <View
                  accessibilityElementsHidden
                  class={props.frame.class}
                  style={props.frame.style}
                >
                  <Skeleton style={props.cover} />
                  <View class="flex-1" style={{ gap: space('xs') }}>
                    <Skeleton style={{ width: '40%', height: 16 }} />
                    <Skeleton style={{ width: '28%', height: 12 }} />
                  </View>
                </View>
              )}
            </Each>
          </SkeletonRegion>
        </If>
        <If when={errorMessage(props.store.library.error(), '记录加载失败')}>
          <Notice
            error
            message={errorMessage(props.store.library.error(), '记录加载失败')}
            retry={props.store.library.refetch}
          />
        </If>
        <If when={empty()}>
          <Empty testID="library-empty">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Icon icon={favorites() ? Heart : HistoryIcon} />
              </EmptyMedia>
              <EmptyTitle>
                {props.filtered
                  ? '这个来源还没有记录'
                  : favorites()
                    ? '还没有收藏的短剧'
                    : '还没有观看记录'}
              </EmptyTitle>
              <EmptyDescription>
                {props.filtered
                  ? '切换到全部来源，或选择其他内容源查看。'
                  : favorites()
                    ? '在详情页点「收藏」，这部剧就会保存在这里。'
                    : '看过的短剧会保存在这里，下次可以从上次的位置接着看。'}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                variant="outline"
                testID="history-empty-discover"
                ref={props.emptyRef}
                onPress={() => {
                  props.store.navigate('discover');
                  props.store.restoreFocus();
                }}
                accessibilityLabel="去找剧"
              >
                {'去找剧'}
              </Button>
            </EmptyContent>
          </Empty>
        </If>
      </View>
    </If>
  );
}

type StatisticsPeriod = 'today' | 'week' | 'month';

const statisticsDayValue = (day: string) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date).getTime();
};

const statisticsToday = () => {
  const value = new Date();
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
};

const statisticsDuration = (value: number) => {
  const minutes = Math.max(0, Math.round(value / 60_000));
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`;
};

const statisticsContentTypeLabel: Record<string, string> = {
  real: '真人',
  comic: '漫剧',
  ai: 'AI',
  unknown: '未知',
};

type HistoryButtonSize = Parameters<typeof Button>[0]['size'];

export function WatchStatisticsPanel(props: {
  store: Store;
  focus: PersonalPageFocus;
  open: boolean;
  onClose: () => void;
  actionSize?: HistoryButtonSize;
  gap: number;
  chart: { height: number; barHeight: number; maxBarWidth?: number };
}) {
  const period = signal<StatisticsPeriod>('week');
  const resetOpen = signal(false);
  const resetBusy = signal(false);
  const localError = signal('');
  const readyScope = signal<string | undefined>(undefined);
  let resetRef: ViewRef | undefined;
  let returnFocus: (() => boolean) | undefined;
  const state = () => props.store.watchStatistics;
  const snapshotForOwner = () =>
    readyScope() === props.focus.scope() ? state().snapshot() : undefined;
  const load = (force: boolean) => {
    const stamp = props.focus.stamp();
    const scope = props.focus.scope();
    void (force ? state().refetch() : state().ensure()).then((snapshot) => {
      if (snapshot && stamp.sameOwner()) readyScope.set(scope);
    });
  };
  let previousScope = props.focus.scope();
  effect(() => {
    const scope = props.focus.scope();
    if (scope !== previousScope) {
      previousScope = scope;
      readyScope.set(undefined);
      returnFocus = undefined;
      resetOpen.set(false);
      resetBusy.set(false);
      localError.set('');
    }
    if (props.open) untracked(() => load(false));
  });
  const days = () => {
    const snapshot = snapshotForOwner();
    if (!snapshot) return [];
    const now = statisticsToday();
    const length = period() === 'today' ? 1 : period() === 'week' ? 7 : 31;
    const cutoff = now - (length - 1) * 86_400_000;
    return snapshot.days.filter((day) => statisticsDayValue(day.day) >= cutoff);
  };
  const total = () => days().reduce((sum, day) => sum + day.duration_ms, 0);
  const hasPeriodData = () => days().some((day) => day.duration_ms > 0);
  const buckets = (key: 'content_types' | 'genres') => {
    const values = new Map<string, number>();
    for (const day of days())
      for (const bucket of day[key])
        values.set(bucket.key, (values.get(bucket.key) ?? 0) + bucket.duration_ms);
    return [...values.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  };
  const bars = () => {
    const end = statisticsToday();
    const values = new Map(days().map((day) => [day.day, day.duration_ms]));
    return Array.from({ length: 7 }, (_, index) => {
      const value = new Date(end - (6 - index) * 86_400_000);
      const day = `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
      return { day, value: values.get(day) ?? 0 };
    });
  };
  const maxBar = () => Math.max(1, ...bars().map((bar) => bar.value));
  const closeReset = (owns: () => boolean) => {
    returnFocus = owns;
    localError.set('');
    resetOpen.set(false);
  };
  const reset = async () => {
    if (!props.focus.active() || resetBusy() || !snapshotForOwner()) return;
    props.store.noteFocusIntent();
    const stamp = props.focus.stamp();
    resetBusy.set(true);
    localError.set('');
    try {
      await state().reset();
      if (stamp.sameOwner()) closeReset(stamp.live);
    } catch (cause) {
      if (stamp.sameOwner()) localError.set(errorMessage(cause, '统计重置失败，请重试'));
    } finally {
      if (stamp.sameOwner()) resetBusy.set(false);
    }
  };
  /** A reset failure belongs to the dialog that owns the action, not to the panel behind it. */
  const resetError = () => (resetOpen() ? localError() : '');
  return (
    <If when={props.open}>
      <Card testID="watch-statistics-panel">
        <CardContent>
          <View style={{ gap: props.gap }}>
            <View
              class="flex-row flex-wrap items-center justify-between"
              style={{ gap: space('sm') }}
            >
              <UiText role="section">观看统计</UiText>
              <View class="flex-row" style={{ gap: space('xs') }}>
                <Button
                  variant="outline"
                  testID="watch-statistics-reset"
                  size={props.actionSize}
                  disabled={state().loading() || !snapshotForOwner()}
                  ref={(ref) => (resetRef = ref)}
                  onPress={() => resetOpen.set(true)}
                  accessibilityLabel="重置统计"
                >
                  {'重置统计'}
                </Button>
                <Button
                  variant="outline"
                  testID="watch-statistics-close"
                  size={props.actionSize}
                  onPress={props.onClose}
                  accessibilityLabel="收起"
                >
                  {'收起'}
                </Button>
              </View>
            </View>
            <If when={state().loading()}>
              <Notice message="正在读取观看统计…" />
            </If>
            <If when={state().error()}>
              <Notice error message={state().error()} retry={() => load(true)} />
            </If>
            <If when={!state().loading() && !state().error() && !snapshotForOwner()}>
              <Notice message="暂时没有可显示的观看统计。开始观看后会出现在这里。" />
            </If>
            <If when={!!snapshotForOwner() && !state().loading()}>
              <Tabs
                value={period()}
                onChange={(event) => period.set(event.value as StatisticsPeriod)}
                testID="watch-statistics-period"
              >
                <TabsList accessibilityLabel="统计周期">
                  <Each
                    of={[
                      { value: 'today', label: '今天' },
                      { value: 'week', label: '近 7 天' },
                      { value: 'month', label: '近 31 天' },
                    ]}
                    key={(option) => option.value}
                  >
                    {(option) => (
                      <TabsTrigger
                        value={option().value}
                        disabled={(option() as { disabled?: boolean }).disabled}
                        testID={`${'watch-statistics-period'}-${option().value}`}
                      >
                        {option().label}
                      </TabsTrigger>
                    )}
                  </Each>
                </TabsList>
              </Tabs>
              <If when={!hasPeriodData()}>
                <Notice message="这个周期还没有观看统计。开始观看后会显示在这里。" />
              </If>
              <If when={hasPeriodData()}>
                <View class="flex-row flex-wrap" style={{ gap: space('lg') }}>
                  <View class="min-w-[160px]" style={{ gap: space('xxs') }}>
                    <UiText role="meta" tone="muted">
                      累计观看
                    </UiText>
                    <UiText role="numeric">{statisticsDuration(total())}</UiText>
                  </View>
                  <View class="min-w-[160px]" style={{ gap: space('xxs') }}>
                    <UiText role="meta" tone="muted">
                      统计起点
                    </UiText>
                    <UiText role="numeric">{snapshotForOwner()?.since ?? '—'}</UiText>
                  </View>
                </View>
                <View style={{ gap: space('xs') }}>
                  <UiText role="meta" tone="muted">
                    最近 7 天
                  </UiText>
                  <View
                    class="flex-row items-end"
                    style={{ height: props.chart.height, gap: space('xs') }}
                  >
                    <Each of={bars()} key={(bar) => bar.day}>
                      {(bar) => (
                        <View class="flex-1 items-center" style={{ gap: space('xxs') }}>
                          <View
                            class="w-full rounded-(--radius) bg-foreground"

                            style={{
                              // A zero day draws no bar: a forced 4px stub claims viewing that never
                              // happened. The bar is data, so it takes foreground, which clears 3:1 on
                              // the page surface in both themes without borrowing a control token.
                              maxWidth: props.chart.maxBarWidth,
                              height:
                                bar().value > 0
                                  ? Math.max(4, (bar().value / maxBar()) * props.chart.barHeight)
                                  : 0,
                            }}
                            accessible
                            accessibilityLabel={`${bar().day} ${statisticsDuration(bar().value)}`}
                          />
                          <UiText role="meta" tone="muted">
                            {bar().day.slice(5)}
                          </UiText>
                        </View>
                      )}
                    </Each>
                  </View>
                </View>
                <View class="flex-row flex-wrap" style={{ gap: space('md') }}>
                  <View class="flex-1 min-w-[220px]" style={{ gap: space('xs') }}>
                    <UiText role="meta" tone="muted">
                      内容类型
                    </UiText>
                    <Each of={buckets('content_types')} key={(entry) => entry[0]}>
                      {(entry) => (
                        <Badge variant="secondary">{`${statisticsContentTypeLabel[entry()[0]] ?? entry()[0]} · ${statisticsDuration(entry()[1])}`}</Badge>
                      )}
                    </Each>
                  </View>
                  <View class="flex-1 min-w-[220px]" style={{ gap: space('xs') }}>
                    <UiText role="meta" tone="muted">
                      题材
                    </UiText>
                    <Each of={buckets('genres')} key={(entry) => entry[0]}>
                      {(entry) => (
                        <Badge variant="secondary">{`${entry()[0]} · ${statisticsDuration(entry()[1])}`}</Badge>
                      )}
                    </Each>
                  </View>
                </View>
              </If>
            </If>
          </View>
        </CardContent>
      </Card>
      <ConfirmDialog
        testID="watch-statistics-reset-confirm"
        open={resetOpen()}
        title="重置观看统计？"
        description="仅重置当前设备当前用户的观看统计，观看记录和播放进度不会删除。"
        destructive
        pending={resetBusy()}
        error={resetError()}
        onOpenChange={(event) => {
          if (!event.open && !resetBusy()) closeReset(props.focus.stamp().live);
        }}
        returnFocus={() => {
          const owns = returnFocus;
          returnFocus = undefined;
          if (owns?.() && props.open) resetRef?.focus();
        }}
        onConfirm={() => void reset()}
        confirmLabel="重置统计"
      />
    </If>
  );
}

type Confirmation = {
  kind: 'single' | 'selected' | 'clear';
  ids: string[];
  title: string;
  source: string;
  index: number;
  inVisit: () => boolean;
};

export type HistoryRegister = PersonalRowRegister;

/**
 * One history page's state, shared by both layouts: the group being read, its management
 * selection and confirmations, and what a return or a settled write may still restore. Records,
 * favorites and the write queue stay with the store's library controller, which keeps an
 * unfinished job's original intent.
 */
export function createHistoryPageState(props: { store: Store }) {
  const statisticsOpen = signal(false);
  const providerFilter = signal('all');
  let submitting = false;
  let cancelLayout = () => {};
  let returnSource: { key: string; owns: () => boolean } | undefined;
  const refs = new Map<string, ViewRef>();
  const category = () => props.store.libraryKind();
  const favorites = () => category() === 'favorites';
  const allEntries = (): LibraryItem[] =>
    favorites() ? props.store.favorites() : props.store.entries();
  const providerView = () =>
    libraryProviderView(allEntries(), providerFilter(), (id) => props.store.providerName(id));
  const providerOptions = () => providerView().options;
  const providerValue = () => providerView().value;
  const entries = (): LibraryItem[] => providerView().entries;
  const owner = () => props.store.library()?.owner_id ?? '';
  const present = () => props.store.activePage('history');
  const focus = createPersonalPageFocus({
    scope: () => personalAccountScope(props.store.account(), props.store.library()?.owner_id),
    section: category,
    present,
    intent: props.store.focusGuard,
  });
  // Each retained page has one state lifetime per visit, account and library tab. A local edit
  // stays until that identity changes; data refreshes within the lifetime leave it untouched.
  const stateKey = computed(() => JSON.stringify([present(), focus.scope(), category()]));
  const managing = linkedSignal(() => {
    stateKey();
    return false;
  });
  const confirmation = linkedSignal<Confirmation | undefined>(() => {
    stateKey();
    return undefined;
  });
  const dialogJob = linkedSignal<number | undefined>(() => {
    stateKey();
    return undefined;
  });
  const localError = linkedSignal(() => {
    stateKey();
    return '';
  });
  const list = createPersonalList({
    focus,
    items: entries,
    id: libraryIdentity,
    snapshot: props.store.library,
    section: category,
  });
  const rows = createPersonalRowFocus(list.list);
  const enabled = () =>
    focus.active() &&
    !!props.store.library() &&
    !!props.store.account() &&
    (props.store.account()?.owner_id ?? '') === owner();
  const management = () =>
    favorites() ? props.store.favoritesManagement : props.store.historyManagement;
  const operation = () => {
    const job = management().operation();
    return job?.ownerId === owner() ? job : undefined;
  };
  const outstanding = () =>
    [props.store.historyManagement.operation(), props.store.favoritesManagement.operation()].find(
      (job) => job?.ownerId === owner() && job?.status !== 'complete',
    );
  const busy = () => !!outstanding();
  /** The other group still owes work, which blocks this group without showing its progress here. */
  const otherBusy = () => busy() && (!operation() || operation()?.status === 'complete');
  const available = () => enabled() && !busy();
  const availableIds = () => {
    const seen = new Set<string>();
    return entries()
      .map(libraryIdentity)
      .filter((id) => {
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
  };
  let selectedKey: string | undefined;
  let retainedSelection: ReadonlySet<string> = new Set();
  const selected = linkedSignal<ReadonlySet<string>>(() => {
    const key = stateKey();
    const available = new Set(availableIds());
    if (key !== selectedKey) {
      selectedKey = key;
      retainedSelection = new Set();
    } else {
      const next = new Set([...retainedSelection].filter((id) => available.has(id)));
      if (next.size !== retainedSelection.size) retainedSelection = next;
    }
    return retainedSelection;
  });
  const replaceSelected = (ids: Iterable<string>) => {
    selected();
    retainedSelection = new Set(ids);
    selected.set(retainedSelection);
  };
  const selectedIds = () => availableIds().filter((id) => selected().has(id));
  const retryLabel = () =>
    operation()?.status === 'unresolved'
      ? favorites()
        ? '确认收藏处理结果'
        : '确认删除结果'
      : `重试剩余（${operation()?.remainingIds.length ?? 0}）`;
  const operationMessage = () => {
    const job = operation();
    if (!job || job.status === 'complete') return '';
    if (job.status === 'pending')
      return favorites()
        ? `正在处理收藏（${job.completedIds.length}/${job.ids.length}）…`
        : `正在删除观看记录（${job.completedIds.length}/${job.ids.length}）…`;
    if (job.status === 'unresolved')
      return favorites()
        ? '收藏处理结果尚未确认，请确认结果后再继续管理。'
        : '删除结果尚未确认，请确认结果后再继续管理。';
    return favorites()
      ? `已处理 ${job.completedIds.length} 条，还有 ${job.remainingIds.length} 条未处理。`
      : `已删除 ${job.completedIds.length} 条，还有 ${job.remainingIds.length} 条未删除。`;
  };
  const queueFocus = (
    key: string,
    owns: () => boolean = focus.stamp().live,
    align: 'center' | 'nearest' = 'center',
  ) => {
    if (!owns()) return;
    const id = rowKeyIdentity(key);
    const index = id ? list.indexOf(id) : -1;
    if (index >= 0 && align === 'center')
      list.list()?.scrollToIndex({ index, viewPosition: 0.5, animated: false });
    rows.queue(owns, () => (id ? { row: key, align } : { ref: refs.get(key), align }));
  };
  const register = (key: string, ref: ViewRef) => {
    refs.set(key, ref);
    rows.wake();
  };
  const registerDetail = (id: string, ref?: ViewRef, previous?: ViewRef) =>
    rows.register(`detail:${id}`, ref, previous);
  const restoreTop = () => {
    if (entries().length) scrollToAnchor(list.list(), 0, 0);
  };
  const openDetail = async (item: LibraryItem) => {
    props.store.noteFocusIntent();
    if (!props.store.providerAvailable(item.drama.provider_id)) {
      localError.set('该记录的内容源已停用。可在设置中启用后再打开。');
      return;
    }
    const source = await list.capture();
    const identity = libraryIdentity(item);
    if (!source?.stamp.live() || !source.ids.includes(identity)) return;
    let returned = false;
    props.store.open(item.drama, () => {
      if (returned || !focus.active() || !source.stamp.current()) return;
      returned = true;
      // The detail may have removed rows. Keep reading from the nearest surviving anchor.
      const destination = list.destination(source.ids, identity);
      if (!list.restoreSource(source)) restoreTop();
      queueFocus(destination ? `detail:${destination}` : 'empty', focus.stamp().live, 'nearest');
    });
  };
  const toggleManaging = async () => {
    props.store.noteFocusIntent();
    const source = await list.capture();
    if (!source?.stamp.live() || !enabled()) return;
    managing.set(!managing());
    replaceSelected([]);
    cancelLayout();
    cancelLayout = afterPersonalLayout(focus, () => {
      if (source.anchor) list.restoreAnchor(source.anchor);
      else restoreTop();
    });
  };
  const closeStatistics = () => {
    const owns = focus.stamp().live;
    statisticsOpen.set(false);
    rows.queue(owns, () => ({ ref: refs.get('statistics') }));
  };
  const close = () => {
    const current = confirmation();
    if (!current) return;
    returnSource = current.inVisit()
      ? { key: current.source, owns: focus.stamp().live }
      : undefined;
    confirmation.set(undefined);
    localError.set('');
  };
  const restoreDialogSource = () => {
    const source = returnSource;
    returnSource = undefined; // Native close and the shared close frame may both call us.
    if (!source?.owns()) return;
    const sourceId = rowKeyIdentity(source.key);
    const availableSource = sourceId
      ? list.indexOf(sourceId) >= 0 && rows.first(source.key)
      : refs.get(source.key);
    const key =
      operation()?.status === 'partial' || operation()?.status === 'unresolved'
        ? 'retry'
        : busy()
          ? 'manage'
          : availableSource
            ? source.key
            : entries().length
              ? 'manage'
              : 'empty';
    queueFocus(key, source.owns);
  };
  const ask = (kind: Confirmation['kind'], ids: string[], title: string, source: string) => {
    if (!available() || !ids.length) return;
    props.store.noteFocusIntent();
    rows.clear();
    returnSource = undefined;
    dialogJob.set(undefined);
    localError.set('');
    confirmation.set({
      kind,
      ids: [...ids],
      title,
      source,
      index: Math.max(
        0,
        entries().findIndex((entry) => ids.includes(libraryIdentity(entry))),
      ),
      inVisit: focus.stamp().inVisit,
    });
  };
  const run = async (retry = false) => {
    const current = confirmation();
    if (submitting || !enabled() || (current && !current.inVisit())) return;
    if (!retry && (!current || !available())) return;
    const job = operation();
    if (retry && (!job || !['partial', 'unresolved'].includes(job.status))) return;
    const index =
      current?.index ??
      Math.max(
        0,
        entries().findIndex((entry) =>
          job!.remainingTargets.some(
            (target) =>
              target.providerId === (entry.drama.provider_id ?? 'hongguo') &&
              target.seriesId === entry.drama.series_id,
          ),
        ),
      );
    submitting = true;
    localError.set('');
    const stamp = focus.stamp();
    try {
      const result = retry
        ? management().retry(job!.id)
        : current!.kind === 'clear'
          ? management().clear()
          : management().remove(current!.ids);
      const id = management().operation()?.id;
      dialogJob.set(id);
      await result;
      if (!stamp.inVisit()) return;
      const settled = operation();
      if (settled?.status !== 'complete' || settled.id !== id) return;
      replaceSelected(selectedIds());
      if (confirmation() !== current || !enabled()) return;
      const items = entries();
      const survivor = items[Math.min(index, items.length - 1)];
      if (!items.length) managing.set(false);
      returnSource = undefined;
      confirmation.set(undefined);
      if (stamp.live()) {
        // Give the native dialog a frame to release focus before scrolling to the survivor.
        cancelLayout();
        cancelLayout = afterPersonalLayout(focus, () =>
          queueFocus(survivor ? `detail:${libraryIdentity(survivor)}` : 'empty', stamp.live),
        );
      }
    } catch (cause) {
      if (stamp.inVisit())
        localError.set(
          errorMessage(cause, favorites() ? '暂时无法处理收藏' : '暂时无法删除观看记录'),
        );
    } finally {
      submitting = false;
    }
  };
  const retry = () => {
    props.store.noteFocusIntent();
    void run(true);
  };
  const toggleStatistics = () => {
    props.store.noteFocusIntent();
    if (statisticsOpen()) closeStatistics();
    else statisticsOpen.set(true);
  };
  const changeKind = (value: string | undefined) => {
    if (value === category()) return;
    props.store.noteFocusIntent();
    props.store.setLibraryKind(value === 'favorites' ? 'favorites' : 'history');
  };
  const changeProvider = (value: string) => {
    if (!providerOptions().some((option) => option.value === value)) return;
    if (providerValue() === value) return;
    props.store.noteFocusIntent();
    replaceSelected([]);
    providerFilter.set(value);
  };
  const select = (id: string, checked: boolean) => {
    props.store.noteFocusIntent();
    const next = new Set(selected());
    if (checked) next.add(id);
    else next.delete(id);
    replaceSelected(next);
  };
  const selectAll = (checked: boolean) => {
    props.store.noteFocusIntent();
    replaceSelected(checked ? availableIds() : []);
  };
  const remove = (item: LibraryItem) =>
    ask(
      'single',
      [libraryIdentity(item)],
      favorites() ? `取消收藏《${item.drama.title}》？` : `移除《${item.drama.title}》的观看记录？`,
      `remove:${libraryIdentity(item)}`,
    );
  const removeSelected = () =>
    ask(
      'selected',
      selectedIds(),
      favorites() ? '取消收藏所选短剧？' : '删除所选观看记录？',
      'selected',
    );
  const clearAll = () =>
    ask(
      'clear',
      entries().map(libraryIdentity),
      favorites() ? '清空本机收藏？' : '清空本机观看记录？',
      'clear',
    );
  effect(() => {
    if (focus.active()) return;
    rows.clear();
    returnSource = undefined;
    cancelLayout();
  });
  // Layout restoration is imperative; the logical state above resets from the same page identity.
  effect(() => {
    stateKey();
    rows.clear();
    returnSource = undefined;
    cancelLayout();
    if (!present()) return;
    cancelLayout = afterPersonalLayout(focus, () => {
      if (list.anchor()) list.restoreAnchor();
      else restoreTop();
    });
  });
  cleanup(() => {
    cancelLayout();
    refs.clear();
  });
  return {
    category,
    favorites,
    providerFilter: providerValue,
    providerOptions,
    changeProvider,
    filtered: () => providerView().filtered,
    canClearAll: () => providerView().canClearAll,
    entries,
    identity: libraryIdentity,
    providerName: (entry: LibraryItem) => props.store.providerName(entry.drama.provider_id),
    sourceAvailable: (entry: LibraryItem) => props.store.providerAvailable(entry.drama.provider_id),
    openSourceSettings: () => props.store.settingsPage(),
    owner,
    present,
    enabled,
    available,
    availableIds,
    selectedIds,
    otherBusy,
    operation,
    retryLabel,
    operationMessage,
    managing,
    selected,
    confirmation,
    dialogJob,
    localError,
    statisticsOpen,
    focus,
    register,
    registerRow: rows.register,
    registerDetail,
    /** The page-level control registered under `key`, such as the manage or retry action. */
    ref: (key: string) => refs.get(key),
    list: list.attach,
    statisticsRef: (ref: ViewRef) => register('statistics', ref),
    closeStatistics,
    toggleStatistics,
    changeKind,
    toggleManaging,
    openDetail,
    select,
    selectAll,
    remove,
    removeSelected,
    clearAll,
    close,
    restoreDialogSource,
    retry,
    confirm: () =>
      void run(
        operation()?.id === dialogJob() &&
          ['partial', 'unresolved'].includes(operation()?.status ?? ''),
      ),
    captureAnchor: list.remember,
    onLayout: rows.wake,
  };
}

export type HistoryPageState = ReturnType<typeof createHistoryPageState>;

/**
 * One history row's own state: the controls the page may restore focus to. The card registers
 * itself only outside management, where it is what a return lands on.
 */
export function createHistoryRow(props: {
  entry: () => LibraryItem;
  managing: () => boolean | undefined;
  register: (id: string, ref?: ViewRef, previous?: ViewRef) => void;
  controlRef: HistoryRegister;
}) {
  const card = signal<ViewRef | undefined>(undefined);
  const detailRef = signal<ViewRef | undefined>(undefined);
  const selectRef = signal<ViewRef | undefined>(undefined);
  const removeRef = signal<ViewRef | undefined>(undefined);
  const progress = () => {
    const entry = props.entry();
    return 'favorite_at' in entry ? undefined : entry;
  };
  const id = () => libraryIdentity(props.entry());
  effect(() => {
    const series = id();
    const owned = props.managing() ? detailRef() : card();
    if (!owned) return;
    props.register(series, owned);
    cleanup(() => props.register(series, undefined, owned));
  });
  const cardRef = (node: ViewRef) => {
    if (!props.managing()) card.set(node);
  };
  effect(() => {
    const series = id();
    const nodes = props.managing() ? { select: selectRef(), remove: removeRef() } : {};
    for (const [kind, node] of Object.entries(nodes))
      if (node) props.controlRef(`${kind}:${series}`, node);
    cleanup(() => {
      for (const [kind, node] of Object.entries(nodes))
        if (node) props.controlRef(`${kind}:${series}`, undefined, node);
    });
  });
  return { progress, detailRef, selectRef, removeRef, cardRef };
}

/** What a record says: its title, the saved position and, when known, how far in it is. */
export function HistoryRowSummary(props: {
  entry: LibraryItem;
  progress: () => Entry | undefined;
  provider: string;
  unavailable?: boolean;
}) {
  return (
    <>
      <View class="flex-row flex-wrap items-center" style={{ gap: space('xs') }}>
        <UiText role="content-title" lines={1}>
          {props.entry.drama.title}
        </UiText>
        <ProviderBadge
          name={props.unavailable ? `${props.provider}（来源不可用）` : props.provider}
        />
      </View>
      <If when={props.progress()}>
        {/* The progress value is a measurement: numeric keeps the tabular figures. */}
        <UiText role="numeric" tone="muted" lines={1}>
          {historyProgress(props.progress())}
        </UiText>
      </If>
      <If when={(props.progress()?.duration ?? 0) > 0}>
        <View class="max-w-[220px]">
          <MediaProgress
            position={props.progress()?.position ?? 0}
            duration={props.progress()?.duration}
          />
        </View>
      </If>
    </>
  );
}

/** Management's two actions for one row: open its detail, and remove the record or favorite. */
export function HistoryRowActions(props: {
  entry: LibraryItem;
  progress: () => Entry | undefined;
  size?: HistoryButtonSize;
  disabled?: boolean;
  open: () => void;
  remove: () => void;
  detailRef: Signal<ViewRef | undefined>;
  removeRef: Signal<ViewRef | undefined>;
}) {
  return (
    <View class="flex-row flex-wrap shrink-0" style={{ gap: space('xs') }}>
      <Button
        testID={historyItemTestID(props.entry, 'history-open')}
        variant="ghost"
        size={props.size}
        ref={(node) => props.detailRef.set?.(node)}
        onPress={props.open}
        accessibilityLabel={`查看${props.entry.drama.title}的详情`}
      >
        {'查看详情'}
      </Button>
      <Button
        variant="outline"
        size={props.size}
        testID={historyItemTestID(props.entry, 'history-remove')}
        disabled={props.disabled}
        ref={(node) => props.removeRef.set?.(node)}
        onPress={props.remove}
        accessibilityLabel={
          props.progress()
            ? `移除${props.entry.drama.title}的观看记录`
            : `取消收藏${props.entry.drama.title}`
        }
      >
        {props.progress() ? '移除' : '取消收藏'}
      </Button>
    </View>
  );
}

/** Management's toolbar: select the whole group, remove the selection, or clear the group. */
export function HistoryManageBar(props: {
  page: HistoryPageState;
  paddingHorizontal: number;
  size?: HistoryButtonSize;
}) {
  const page = props.page;
  return (
    <View
      class="flex-row flex-wrap items-center justify-between rounded-xl bg-surface-subtle"
      style={{
        gap: space('sm'),
        paddingHorizontal: props.paddingHorizontal,
        paddingVertical: space('xs'),
      }}
    >
      <Checkbox
        testID="history-select-all"
        checked={
          !!page.availableIds().length && page.selectedIds().length === page.availableIds().length
        }
        indeterminate={
          page.selectedIds().length > 0 && page.selectedIds().length < page.availableIds().length
        }
        disabled={!page.available() || !page.availableIds().length}
        onChange={(event) => page.selectAll(event.checked)}
        accessibilityLabel="全选"
      >
        {'全选'}
      </Checkbox>
      <View class="flex-row flex-wrap items-center" style={{ gap: space('xs') }}>
        <If when={!page.canClearAll()}>
          <UiText role="meta" tone="muted">
            {page.favorites() ? '切换全部来源后可清空本机收藏' : '切换全部来源后可清空本机记录'}
          </UiText>
        </If>
        <Button
          variant="outline"
          testID="history-delete-selected"
          size={props.size}
          disabled={!page.available() || !page.selectedIds().length}
          ref={(ref) => page.register('selected', ref)}
          onPress={page.removeSelected}
          accessibilityLabel={
            page.favorites()
              ? `取消收藏所选（${page.selectedIds().length}）`
              : `删除所选（${page.selectedIds().length}）`
          }
        >
          {page.favorites()
            ? `取消收藏所选（${page.selectedIds().length}）`
            : `删除所选（${page.selectedIds().length}）`}
        </Button>
        <Button
          variant="outline"
          testID="history-clear"
          size={props.size}
          disabled={!page.available() || !page.entries().length || !page.canClearAll()}
          ref={(ref) => page.register('clear', ref)}
          onPress={page.clearAll}
          accessibilityLabel={
            page.canClearAll()
              ? page.favorites()
                ? '清空本机收藏'
                : '清空本机记录'
              : '切换全部来源后可清空本机记录'
          }
        >
          {page.favorites() ? '清空本机收藏' : '清空本机记录'}
        </Button>
      </View>
    </View>
  );
}

/** How the write queue stands: its progress, a failure, and the one action that resumes it. */
export function HistoryOperation(props: { page: HistoryPageState; children: JSX.Element }) {
  const page = props.page;
  let retryScope: (() => boolean) | undefined;
  const unresolved = () =>
    page.operation()?.status === 'partial' || page.operation()?.status === 'unresolved';
  return (
    <View testID="history-operation" style={{ gap: space('sm') }}>
      {props.children}
      <If when={unresolved()}>
        <View class="flex-row">
          <SourceFocus
            // A retry which is now pending hands focus back to management, not a new account.
            onRemoved={() => {
              if (retryScope?.() && page.enabled() && page.operation()?.status === 'pending')
                page.ref('manage')?.focus();
            }}
            render={(source) => (
              <Button
                variant="outline"
                testID="history-operation-retry"
                disabled={!page.enabled()}
                ref={(ref) => page.register('retry', ref)}
                onPress={page.retry}
                accessibilityLabel={page.retryLabel()}
                onFocus={() => {
                  retryScope = page.focus.stamp().inVisit;
                  source.onFocus();
                }}
                onBlur={() => {
                  source.onBlur();
                }}
              >
                {page.retryLabel()}
              </Button>
            )}
          />
        </View>
      </If>
    </View>
  );
}

/** Asks before a removal, and stays open on a partial or unconfirmed result to offer the retry. */
export function HistoryConfirmation(props: { page: HistoryPageState }) {
  const page = props.page;
  const operation = page.operation;
  const job = () => operation()?.id === page.dialogJob();
  const unresolved = () => job() && ['partial', 'unresolved'].includes(operation()?.status ?? '');
  return (
    <ConfirmDialog
      testID="history-confirm"
      open={!!page.confirmation()}
      title={page.confirmation()?.title ?? '删除观看记录？'}
      description={
        page.favorites()
          ? page.confirmation()?.kind === 'clear'
            ? page.owner()
              ? '仅清空本机收藏，不取消账号云端收藏；观看记录保留。'
              : '仅清空本机收藏，观看记录保留。'
            : page.owner()
              ? '取消收藏会同步到当前账号；观看记录保留。'
              : '从本机收藏移除，观看记录保留。'
          : page.confirmation()?.kind === 'single'
            ? '仅删除本机观看记录和已保存的观看位置，再次播放会重新记录。'
            : `将删除本机 ${page.confirmation()?.ids.length ?? 0} 条观看记录和已保存的观看位置，再次播放会重新记录。`
      }
      destructive
      pending={job() && operation()?.status === 'pending'}
      cancelLabel={job() && operation()?.status === 'pending' ? '关闭' : '取消'}
      confirmLabel={
        unresolved()
          ? page.retryLabel()
          : page.confirmation()?.kind === 'clear'
            ? page.favorites()
              ? '清空本机收藏'
              : '清空本机记录'
            : page.favorites()
              ? '取消收藏'
              : page.confirmation()?.kind === 'single'
                ? '移除记录'
                : '删除记录'
      }
      error={
        page.localError() || (job() && operation()?.status !== 'pending' ? operation()?.error : '')
      }
      onOpenChange={(event) => {
        if (!event.open) page.close();
      }}
      returnFocus={page.restoreDialogSource}
      onConfirm={page.confirm}
    />
  );
}
