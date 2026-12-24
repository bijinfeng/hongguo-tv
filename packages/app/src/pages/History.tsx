import { t } from 'nsh/i18n';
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
  focusClass,
  MediaProgress,
  Notice,
  SkeletonRegion,
  SourceFocus,
  space,
  UiText,
} from '../../../ui/src/index';
import { Card, CardContent, Checkbox } from 'nsh-longbridge';
import {
  cleanup,
  computed,
  effect,
  type JSX,
  linkedSignal,
  type Signal,
  signal,
  untracked,
  View,
  type ViewProps,
  type ViewRef,
} from 'nsh';
import { Heart, History as HistoryIcon } from 'nsh-icon-lucide';
import { historyProgress, playbackTime } from '../format';
import { errorMessage } from '../error-messages';
import { type LocalizedText, resolveText, text } from '../i18n';

import type { FavoriteEntry, Library, LibraryKind } from '../../../core-client/src/index';
import type { Store } from '../store';
import {
  afterPersonalLayout,
  type BusinessRowLayout,
  createPersonalList,
  createPersonalPageFocus,
  createPersonalRowFocus,
  personalAccountScope,
  type PersonalPageFocus,
  type PersonalRowRegister,
} from '../business-row';
import { scrollToAnchor } from './personal-list';
import { dramaIdentity } from '../content-identity';
import { dramaTitle } from '../content-labels';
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
export const historyLabel = (entry: LibraryItem, provider?: string) => {
  const body = (() => {
    if ('favorite_at' in entry) {
      return t('history.label.favorite', { title: dramaTitle(entry.drama.title) });
    }
    const title = dramaTitle(entry.drama.title);
    const episode = entry.episode ?? 0;
    if (episode > 0) {
      return entry.completed
        ? t('history.label.completedEpisode', { title, episode })
        : t('history.label.watchingEpisode', {
          title,
          episode,
          time: playbackTime(entry.position),
        });
    }
    return entry.completed
      ? t('history.label.completed', { title })
      : t('history.label.watching', { title, time: playbackTime(entry.position) });
  })();
  return provider ? `${provider} · ${body}` : body;
};

/** The two groups the page splits a reader's library into. */
export const libraryTabs = () => [
  { value: 'history', title: t('history.title') },
  { value: 'favorites', title: t('favorites.title') },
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
  const libraryError = () =>
    resolveText(errorMessage(props.store.library.error(), 'errors.operation.recordLoad'));
  const empty = () =>
    !(
      props.hasItems?.() ?? (favorites() ? props.store.favorites() : props.store.entries()).length
    ) && props.store.library.state() === 'ready';
  return (
    <If when={props.store.library.loading() || props.store.library.error() || empty()}>
      <View class='gap-3'>
        <If when={props.store.library.loading()}>
          {/* Record rows keep their own geometry: cover, title, one meta line. */}
          <SkeletonRegion
            label={t(favorites() ? 'library.loading.favorites' : 'library.loading.history')}
            testID='library-pending'
            class='flex-col'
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
                  <View class='flex-1' style={{ gap: space('xs') }}>
                    <Skeleton style={{ width: '40%', height: 16 }} />
                    <Skeleton style={{ width: '28%', height: 12 }} />
                  </View>
                </View>
              )}
            </Each>
          </SkeletonRegion>
        </If>
        <If when={libraryError()}>
          <Notice error message={libraryError()} retry={props.store.library.refetch} />
        </If>
        <If when={empty()}>
          <Empty testID='library-empty'>
            <EmptyHeader>
              <EmptyMedia variant='icon'>
                <Icon icon={favorites() ? Heart : HistoryIcon} />
              </EmptyMedia>
              <EmptyTitle>
                {props.filtered
                  ? t('library.empty.filteredTitle')
                  : favorites()
                  ? t('favorites.empty.title')
                  : t('history.empty.title')}
              </EmptyTitle>
              <EmptyDescription>
                {props.filtered
                  ? t('library.empty.filteredDescription')
                  : favorites()
                  ? t('favorites.empty.description')
                  : t('history.empty.description')}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                variant='outline'
                testID='history-empty-discover'
                class={focusClass()}
                ref={props.emptyRef}
                onPress={() => {
                  props.store.navigate('discover');
                  props.store.restoreFocus();
                }}
                accessibilityLabel={t('library.action.browse')}
              >
                {t('library.action.browse')}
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
  if (minutes < 60) return t('history.stats.duration.minutes', { minutes });
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest
    ? t('history.stats.duration.hoursMinutes', { hours, rest })
    : t('history.stats.duration.hours', { hours });
};

const statisticsContentTypeLabel = (value: string) => {
  switch (value) {
    case 'real':
      return t('history.stats.contentType.real');
    case 'comic':
      return t('history.stats.contentType.comic');
    case 'ai':
      return t('history.stats.contentType.ai');
    case 'unknown':
      return t('history.stats.contentType.unknown');
    default:
      return value;
  }
};

type HistoryButtonSize = Parameters<typeof Button>[0]['size'];

export function WatchStatisticsPanel(props: {
  store: Store;
  focus: PersonalPageFocus;
  open: boolean;
  onClose: () => void;
  actionSize?: HistoryButtonSize;
  closeRef?: (ref: ViewRef) => void;
  gap: number;
  chart: { height: number; barHeight: number; maxBarWidth?: number };
}) {
  const period = signal<StatisticsPeriod>('week');
  const resetOpen = signal(false);
  const resetBusy = signal(false);
  const localError = signal<LocalizedText | undefined>(undefined);
  const readyScope = signal<string | undefined>(undefined);
  let resetRef: ViewRef | undefined;
  let returnFocus: (() => boolean) | undefined;
  const resetFocus = createPersonalRowFocus(() => undefined);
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
    const open = props.open;
    untracked(() => {
      if (scope !== previousScope) {
        previousScope = scope;
        readyScope.set(undefined);
        returnFocus = undefined;
        resetOpen.set(false);
        resetBusy.set(false);
        localError.set(undefined);
      }
      if (open) load(false);
    });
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
    for (const day of days()) {
      for (const bucket of day[key]) {
        values.set(bucket.key, (values.get(bucket.key) ?? 0) + bucket.duration_ms);
      }
    }
    return [...values.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  };
  const bars = () => {
    const end = statisticsToday();
    const values = new Map(days().map((day) => [day.day, day.duration_ms]));
    return Array.from({ length: 7 }, (_, index) => {
      const value = new Date(end - (6 - index) * 86_400_000);
      const day = `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${
        String(value.getDate()).padStart(2, '0')
      }`;
      return { day, value: values.get(day) ?? 0 };
    });
  };
  const maxBar = () => Math.max(1, ...bars().map((bar) => bar.value));
  const closeReset = (owns: () => boolean) => {
    returnFocus = owns;
    localError.set(undefined);
    resetOpen.set(false);
  };
  const openReset = () => {
    // The modal must not restore the trigger on its own when a background save settles.
    resetRef?.blur();
    resetOpen.set(true);
  };
  const reset = async () => {
    if (!props.focus.active() || resetBusy() || !snapshotForOwner()) return;
    props.store.noteFocusIntent();
    const stamp = props.focus.stamp();
    resetBusy.set(true);
    localError.set(undefined);
    try {
      await state().reset();
      if (stamp.sameOwner()) closeReset(stamp.live);
    } catch (cause) {
      if (stamp.sameOwner()) localError.set(errorMessage(cause, 'errors.operation.statsReset'));
    } finally {
      if (stamp.sameOwner()) resetBusy.set(false);
    }
  };
  /** A reset failure belongs to the dialog that owns the action, not to the panel behind it. */
  const resetError = () => (resetOpen() ? resolveText(localError()) : '');
  return (
    <If when={props.open}>
      <Card testID='watch-statistics-panel'>
        <CardContent>
          <View style={{ gap: props.gap }}>
            <View
              class='flex-row flex-wrap items-center justify-between'
              style={{ gap: space('sm') }}
            >
              <UiText role='section'>{t('history.stats.title')}</UiText>
              <View class='flex-row' style={{ gap: space('xs') }}>
                <Button
                  variant='outline'
                  testID='watch-statistics-reset'
                  class={focusClass()}
                  size={props.actionSize}
                  disabled={state().loading() || !snapshotForOwner()}
                  ref={(ref) => (resetRef = ref)}
                  onPress={openReset}
                  accessibilityLabel={t('history.stats.reset')}
                >
                  {t('history.stats.reset')}
                </Button>
                <Button
                  variant='outline'
                  testID='watch-statistics-close'
                  ref={props.closeRef}
                  class={focusClass()}
                  size={props.actionSize}
                  onPress={props.onClose}
                  accessibilityLabel={t('history.stats.hide')}
                >
                  {t('history.stats.hide')}
                </Button>
              </View>
            </View>
            <If when={state().loading()}>
              <Notice message={t('history.stats.loading')} />
            </If>
            <If when={state().error()}>
              <Notice error message={state().error()} retry={() => load(true)} />
            </If>
            <If when={!state().loading() && !state().error() && !snapshotForOwner()}>
              <Notice message={t('history.stats.unavailable')} />
            </If>
            <If when={!!snapshotForOwner() && !state().loading()}>
              <Tabs
                value={period()}
                onChange={(event) => period.set(event.value as StatisticsPeriod)}
                testID='watch-statistics-period'
              >
                <TabsList accessibilityLabel={t('history.stats.period.label')}>
                  <Each
                    of={[
                      { value: 'today', label: t('history.stats.period.today') },
                      { value: 'week', label: t('history.stats.period.week') },
                      { value: 'month', label: t('history.stats.period.month') },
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
                <Notice message={t('history.stats.periodEmpty')} />
              </If>
              <If when={hasPeriodData()}>
                <View class='flex-row flex-wrap' style={{ gap: space('lg') }}>
                  <View class='min-w-[160px]' style={{ gap: space('xxs') }}>
                    <UiText role='meta' tone='muted'>
                      {t('history.stats.totalLabel')}
                    </UiText>
                    <UiText role='numeric'>{statisticsDuration(total())}</UiText>
                  </View>
                  <View class='min-w-[160px]' style={{ gap: space('xxs') }}>
                    <UiText role='meta' tone='muted'>
                      {t('history.stats.sinceLabel')}
                    </UiText>
                    <UiText role='numeric'>{snapshotForOwner()?.since ?? '—'}</UiText>
                  </View>
                </View>
                <View style={{ gap: space('xs') }}>
                  <UiText role='meta' tone='muted'>
                    {t('history.stats.recent7')}
                  </UiText>
                  <View
                    class='flex-row items-end'
                    style={{ height: props.chart.height, gap: space('xs') }}
                  >
                    <Each of={bars()} key={(bar) => bar.day}>
                      {(bar) => (
                        <View class='flex-1 items-center' style={{ gap: space('xxs') }}>
                          <View
                            class='w-full rounded-(--radius) bg-foreground'
                            style={{
                              // A zero day draws no bar: a forced 4px stub claims viewing that never
                              // happened. The bar is data, so it takes foreground, which clears 3:1 on
                              // the page surface in both themes without borrowing a control token.
                              maxWidth: props.chart.maxBarWidth,
                              height: bar().value > 0
                                ? Math.max(4, (bar().value / maxBar()) * props.chart.barHeight)
                                : 0,
                            }}
                            accessible
                            accessibilityLabel={t('history.stats.barLabel', {
                              day: bar().day,
                              duration: statisticsDuration(bar().value),
                            })}
                          />
                          <UiText role='meta' tone='muted'>
                            {bar().day.slice(5)}
                          </UiText>
                        </View>
                      )}
                    </Each>
                  </View>
                </View>
                <View class='flex-row flex-wrap' style={{ gap: space('md') }}>
                  <View class='flex-1 min-w-[220px]' style={{ gap: space('xs') }}>
                    <UiText role='meta' tone='muted'>
                      {t('history.stats.contentTypes')}
                    </UiText>
                    <Each of={buckets('content_types')} key={(entry) => entry[0]}>
                      {(entry) => (
                        <Badge variant='secondary'>
                          {t('history.stats.bucketLabel', {
                            label: statisticsContentTypeLabel(entry()[0]),
                            duration: statisticsDuration(entry()[1]),
                          })}
                        </Badge>
                      )}
                    </Each>
                  </View>
                  <View class='flex-1 min-w-[220px]' style={{ gap: space('xs') }}>
                    <UiText role='meta' tone='muted'>
                      {t('history.stats.genres')}
                    </UiText>
                    <Each of={buckets('genres')} key={(entry) => entry[0]}>
                      {(entry) => (
                        <Badge variant='secondary'>
                          {t('history.stats.bucketLabel', {
                            label: entry()[0],
                            duration: statisticsDuration(entry()[1]),
                          })}
                        </Badge>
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
        testID='watch-statistics-reset-confirm'
        open={resetOpen()}
        title={t('history.stats.resetConfirmTitle')}
        description={t('history.stats.resetConfirmDescription')}
        destructive
        pending={resetBusy()}
        error={resetError()}
        onOpenChange={(event) => {
          if (!event.open && !resetBusy()) closeReset(props.focus.stamp().live);
        }}
        returnFocus={() => {
          const owns = returnFocus;
          returnFocus = undefined;
          if (owns) resetFocus.queue(() => owns() && props.open, () => ({ ref: resetRef }));
        }}
        onConfirm={() => void reset()}
        confirmLabel={t('history.stats.reset')}
      />
    </If>
  );
}

type Confirmation = {
  kind: 'single' | 'selected' | 'clear';
  ids: string[];
  title: LocalizedText;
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
  const localErrorText = linkedSignal<LocalizedText | undefined>(() => {
    stateKey();
    return undefined;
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
    focus.active()
    && !!props.store.library()
    && !!props.store.account()
    && (props.store.account()?.owner_id ?? '') === owner();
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
        ? t('favorites.operation.confirmResult')
        : t('history.operation.confirmResult')
      : t('library.operation.retryRemaining', {
        count: operation()?.remainingIds.length ?? 0,
      });
  const operationMessage = () => {
    const job = operation();
    if (!job || job.status === 'complete') return '';
    if (job.status === 'pending') {
      return favorites()
        ? t('favorites.operation.pending', {
          completed: job.completedIds.length,
          total: job.ids.length,
        })
        : t('history.operation.pending', {
          completed: job.completedIds.length,
          total: job.ids.length,
        });
    }
    if (job.status === 'unresolved') {
      return favorites() ? t('favorites.operation.unresolved') : t('history.operation.unresolved');
    }
    return favorites()
      ? t('favorites.operation.partial', {
        completed: job.completedIds.length,
        remaining: job.remainingIds.length,
      })
      : t('history.operation.partial', {
        completed: job.completedIds.length,
        remaining: job.remainingIds.length,
      });
  };
  const queueFocus = (
    key: string,
    owns: () => boolean = focus.stamp().live,
    align: 'center' | 'nearest' = 'center',
  ) => {
    if (!owns()) return;
    const id = rowKeyIdentity(key);
    const index = id ? list.indexOf(id) : -1;
    if (index >= 0 && align === 'center') {
      list.list()?.scrollToIndex({ index, viewPosition: 0.5, animated: false });
    }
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
      localErrorText.set(text('library.error.providerDisabled'));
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
    localErrorText.set(undefined);
  };
  const restoreDialogSource = () => {
    const source = returnSource;
    returnSource = undefined; // Native close and the shared close frame may both call us.
    if (!source?.owns()) return;
    const sourceId = rowKeyIdentity(source.key);
    const availableSource = sourceId
      ? list.indexOf(sourceId) >= 0 && rows.first(source.key)
      : refs.get(source.key);
    const key = operation()?.status === 'partial' || operation()?.status === 'unresolved'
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
  const ask = (kind: Confirmation['kind'], ids: string[], title: LocalizedText, source: string) => {
    if (!available() || !ids.length) return;
    props.store.noteFocusIntent();
    rows.clear();
    returnSource = undefined;
    dialogJob.set(undefined);
    localErrorText.set(undefined);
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
    const index = current?.index
      ?? Math.max(
        0,
        entries().findIndex((entry) =>
          job!.remainingTargets.some(
            (target) =>
              target.providerId === (entry.drama.provider_id ?? 'hongguo')
              && target.seriesId === entry.drama.series_id,
          )
        ),
      );
    submitting = true;
    localErrorText.set(undefined);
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
        cancelLayout = afterPersonalLayout(
          focus,
          () => queueFocus(survivor ? `detail:${libraryIdentity(survivor)}` : 'empty', stamp.live),
        );
      }
    } catch (cause) {
      if (stamp.inVisit()) {
        localErrorText.set(
          errorMessage(
            cause,
            favorites() ? 'errors.operation.favoriteSave' : 'errors.operation.deleteUnconfirmed',
          ),
        );
      }
    } finally {
      submitting = false;
    }
  };
  const retry = (onIntent?: () => void) => {
    props.store.noteFocusIntent();
    onIntent?.();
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
      text(favorites() ? 'favorites.confirm.removeOneTitle' : 'history.confirm.removeOneTitle', {
        title: dramaTitle(item.drama.title),
      }),
      `remove:${libraryIdentity(item)}`,
    );
  const removeSelected = () =>
    ask(
      'selected',
      selectedIds(),
      text(
        favorites()
          ? 'favorites.confirm.removeSelectedTitle'
          : 'history.confirm.removeSelectedTitle',
      ),
      'selected',
    );
  const clearAll = () =>
    ask(
      'clear',
      entries().map(libraryIdentity),
      text(favorites() ? 'favorites.confirm.clearTitle' : 'history.confirm.clearTitle'),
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
    localError: () => resolveText(localErrorText()),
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
    queueFocus,
    retry,
    confirm: () =>
      void run(
        operation()?.id === dialogJob()
          && ['partial', 'unresolved'].includes(operation()?.status ?? ''),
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
    for (const [kind, node] of Object.entries(nodes)) {
      if (node) props.controlRef(`${kind}:${series}`, node);
    }
    cleanup(() => {
      for (const [kind, node] of Object.entries(nodes)) {
        if (node) props.controlRef(`${kind}:${series}`, undefined, node);
      }
    });
  });
  return { progress, detailRef, selectRef, removeRef, cardRef };
}

/** What a record says: its title, the saved position and, when known, how far in it is. */
export function HistoryRowSummary(props: {
  entry: LibraryItem;
  progress: () => Entry | undefined;
  provider?: string;
  titleRole?: 'content-title' | 'title';
  titleLines?: number;
}) {
  return (
    <>
      <View class='min-w-0'>
        <UiText
          testID={historyItemTestID(props.entry, 'history-title')}
          role={props.titleRole ?? 'content-title'}
          lines={props.titleLines ?? 1}
        >
          {dramaTitle(props.entry.drama.title)}
        </UiText>
      </View>
      <If when={props.provider || props.progress()}>
        <View class='flex-row flex-wrap items-center' style={{ gap: space('xs') }}>
          <If when={props.provider}>
            <Badge
              variant='secondary'
              testID={historyItemTestID(props.entry, 'history-provider-badge')}
            >
              {props.provider}
            </Badge>
          </If>
          <If when={props.progress()}>
            {/* The progress value is a measurement: numeric keeps the tabular figures. */}
            <UiText role='numeric' tone='muted' lines={1}>
              {historyProgress(props.progress())}
            </UiText>
          </If>
        </View>
      </If>
      <If when={(props.progress()?.duration ?? 0) > 0}>
        <View class='max-w-[220px]'>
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
  orientation?: 'vertical';
  disabled?: boolean;
  open: () => void;
  remove: () => void;
  detailRef: Signal<ViewRef | undefined>;
  removeRef: Signal<ViewRef | undefined>;
}) {
  return (
    <View
      class={`${props.orientation === 'vertical' ? 'flex-col' : 'flex-row flex-wrap'} shrink-0`}
      style={{ gap: space('xs') }}
    >
      <Button
        testID={historyItemTestID(props.entry, 'history-open')}
        class={focusClass()}
        variant='ghost'
        size={props.size}
        ref={(node) => props.detailRef.set?.(node)}
        onPress={props.open}
        accessibilityLabel={t('library.action.viewDetailsLabel', {
          title: dramaTitle(props.entry.drama.title),
        })}
      >
        {t('library.action.viewDetails')}
      </Button>
      <Button
        variant='outline'
        size={props.size}
        testID={historyItemTestID(props.entry, 'history-remove')}
        class={focusClass()}
        disabled={props.disabled}
        ref={(node) => props.removeRef.set?.(node)}
        onPress={props.remove}
        accessibilityLabel={props.progress()
          ? t('history.row.removeLabel', { title: dramaTitle(props.entry.drama.title) })
          : t('favorites.row.unfavoriteLabel', { title: dramaTitle(props.entry.drama.title) })}
      >
        {props.progress() ? t('library.action.remove') : t('favorites.action.remove')}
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
  const selectedLabel = () =>
    page.favorites()
      ? t('favorites.selected.remove', { count: page.selectedIds().length })
      : t('history.selected.delete', { count: page.selectedIds().length });
  const clearLabel = () =>
    page.favorites() ? t('favorites.clear.action') : t('history.clear.action');
  return (
    <View
      class='flex-row flex-wrap items-center justify-between rounded-xl bg-surface-subtle'
      style={{
        gap: space('sm'),
        paddingHorizontal: props.paddingHorizontal,
        paddingVertical: space('xs'),
      }}
    >
      <Checkbox
        testID='history-select-all'
        class={focusClass('row')}
        checked={!!page.availableIds().length
          && page.selectedIds().length === page.availableIds().length}
        indeterminate={page.selectedIds().length > 0
          && page.selectedIds().length < page.availableIds().length}
        disabled={!page.available() || !page.availableIds().length}
        onChange={(event) => page.selectAll(event.checked)}
        accessibilityLabel={t('library.action.selectAll')}
      >
        {t('library.action.selectAll')}
      </Checkbox>
      <View class='flex-row flex-wrap items-center' style={{ gap: space('xs') }}>
        <If when={!page.canClearAll()}>
          <UiText role='meta' tone='muted'>
            {t(page.favorites() ? 'favorites.clear.blocked' : 'history.clear.blocked')}
          </UiText>
        </If>
        <Button
          variant='outline'
          testID='history-delete-selected'
          class={focusClass()}
          size={props.size}
          disabled={!page.available() || !page.selectedIds().length}
          ref={(ref) => page.register('selected', ref)}
          onPress={page.removeSelected}
          accessibilityLabel={selectedLabel()}
        >
          {selectedLabel()}
        </Button>
        <Button
          variant='outline'
          testID='history-clear'
          class={focusClass()}
          size={props.size}
          disabled={!page.available() || !page.entries().length || !page.canClearAll()}
          ref={(ref) => page.register('clear', ref)}
          onPress={page.clearAll}
          accessibilityLabel={page.canClearAll() ? clearLabel() : t('history.clear.blocked')}
        >
          {clearLabel()}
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
    <View testID='history-operation' style={{ gap: space('sm') }}>
      {props.children}
      <If when={unresolved()}>
        <View class='flex-row'>
          <SourceFocus
            // A retry which is now pending hands focus back to management, not a new account.
            onRemoved={() => {
              const owns = retryScope;
              if (owns) {
                page.queueFocus(
                  'manage',
                  () => owns() && page.enabled() && page.operation()?.status === 'pending',
                );
              }
            }}
            render={(source) => (
              <Button
                variant='outline'
                testID='history-operation-retry'
                class={focusClass()}
                disabled={!page.enabled()}
                ref={(ref) => page.register('retry', ref)}
                onPress={() => page.retry(() => {
                  retryScope = page.focus.stamp().live;
                })}
                accessibilityLabel={page.retryLabel()}
                onFocus={() => {
                  retryScope = page.focus.stamp().live;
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

const operationError = (job: { error?: string; errorText?: LocalizedText } | undefined) =>
  job?.errorText ? resolveText(job.errorText) : (job?.error ?? '');

/** Asks before a removal, and stays open on a partial or unconfirmed result to offer the retry. */
export function HistoryConfirmation(props: { page: HistoryPageState }) {
  const page = props.page;
  const operation = page.operation;
  const confirmation = () => page.confirmation();
  const job = () => operation()?.id === page.dialogJob();
  const unresolved = () => job() && ['partial', 'unresolved'].includes(operation()?.status ?? '');
  return (
    <ConfirmDialog
      testID='history-confirm'
      open={!!confirmation()}
      title={resolveText(confirmation()?.title) || t('history.confirm.defaultTitle')}
      description={page.favorites()
        ? confirmation()?.kind === 'clear'
          ? page.owner()
            ? t('favorites.confirm.clearSyncedDescription')
            : t('favorites.confirm.clearLocalDescription')
          : page.owner()
          ? t('favorites.confirm.removeSyncedDescription')
          : t('favorites.confirm.removeLocalDescription')
        : confirmation()?.kind === 'single'
        ? t('history.confirm.removeSingleDescription')
        : t('history.confirm.removeSelectedDescription', {
          count: confirmation()?.ids.length ?? 0,
        })}
      destructive
      pending={job() && operation()?.status === 'pending'}
      cancelLabel={job() && operation()?.status === 'pending'
        ? t('library.action.close')
        : t('library.action.cancel')}
      confirmLabel={unresolved()
        ? page.retryLabel()
        : confirmation()?.kind === 'clear'
        ? page.favorites()
          ? t('favorites.clear.action')
          : t('history.clear.action')
        : page.favorites()
        ? t('favorites.action.remove')
        : confirmation()?.kind === 'single'
        ? t('history.confirm.removeRecord')
        : t('history.confirm.deleteRecords')}
      error={page.localError()
        || (job() && operation()?.status !== 'pending' ? operationError(operation()) : '')}
      onOpenChange={(event) => {
        if (!event.open) page.close();
      }}
      returnFocus={page.restoreDialogSource}
      onConfirm={page.confirm}
    />
  );
}
