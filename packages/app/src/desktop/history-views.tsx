import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import {
  Badge,
  Button,
  Card,
  CardContent,
  Checkbox,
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
} from 'nsh-ui';
import {
  ConfirmDialog,
  focusRingClass,
  MediaProgress,
  Notice,
  SkeletonRegion,
  SourceFocus,
  space,
  UiText,
} from '../../../ui/src/desktop';
import {
  cleanup,
  effect,
  type JSX,
  type Signal,
  signal,
  untracked,
  View,
  type ViewProps,
  type ViewRef,
} from 'nsh';
import { Heart, History as HistoryIcon } from 'nsh-icon-lucide';
import { errorMessage } from '../error-messages';
import { historyProgress } from '../format';
import { type LocalizedText, resolveText } from '../i18n';
import {
  type BusinessRowLayout,
  createPersonalRowFocus,
  type PersonalPageFocus,
} from '../business-row';
import { dramaTitle } from '../content-labels';
import { historyItemTestID, libraryIdentity, type LibraryItem } from '../pages/history/model';
import type { HistoryPageState, HistoryRegister } from './history-state';
import type { Library, LibraryKind } from '../../../core-client/src/index';
import type { Store } from '../store';

type Entry = Library['entries'][number];
const focusClass = (_role?: string) => focusRingClass();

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
                disabled={!page.enabled() || page.operation()?.status === 'pending'}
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
