import { cleanup, effect, fontScale, signal, View, windowSize } from 'nsh';
import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import {
  Bell,
  Calendar as CalendarIcon,
  Check,
  ChevronRight,
  Clock,
  Heart,
  Play,
} from 'nsh-icon-lucide';

import {
  ConfirmDialog,
  MOBILE_PILL,
  MOBILE_RADIUS,
  MobileButton,
  MobileCardGroup,
  mobileCardStyle,
  mobileColor,
  MobileCoverRow,
  MobileEmpty,
  MobileGlass,
  MobileIconButton,
  MobileListRow,
  MobilePosterCard,
  MobileSectionTabs,
  MobileSegmented,
  MobileText,
  MobileTextButton,
  Notice,
} from '../../../ui/src/mobile';
import { MobileSignedOut } from './SignedOut';
import { isLandscapePhone } from './layout';
import { dramaTitle } from '../content-labels';
import { playbackTime } from '../format';
import { errorMessage } from '../error-messages';
import { resolveText } from '../i18n';
import { LibrarySyncNotice } from './LibrarySyncNotice';
import { createHistoryPageState, HistoryConfirmation, HistoryOperation } from './history-state';
import { historyItemTestID, historyLabel, type LibraryItem } from '../pages/History';
import { followCaption } from '../pages/Following';
import {
  reservationItemId,
  reservationItemTarget,
  reservationPublishLabel,
} from '../pages/reservation-labels';
import { PageScroll } from './PageScroll';
import { MobileProviderFilter } from './ProviderFilter';
import type { Store } from '../store';
import { useMobilePresentation } from './presentation';

type LibraryTab = 'history' | 'favorites' | 'following' | 'reservations';

function entryMeta(entry: LibraryItem) {
  if ('favorite_at' in entry) {
    const count = entry.drama.episode_count;
    return count ? t('episode.total', { count }) : '';
  }
  const episode = entry.episode ?? 0;
  if (episode > 0) {
    if (entry.completed) return t('history.progress.episodeCompleted', { episode });
    const total = entry.duration ? playbackTime(entry.duration) : '';
    return total
      ? t('mobile.library.watchingEpisode', {
        episode,
        time: playbackTime(entry.position),
        total,
      })
      : t('history.progress.episodeWatching', { episode, time: playbackTime(entry.position) });
  }
  return entry.completed
    ? t('history.progress.completed')
    : t('history.progress.watching', { time: playbackTime(entry.position) });
}

function favoriteCaption(item: LibraryItem) {
  const count = item.drama.episode_count ?? 0;
  const tag = item.drama.tags?.find((value) => value.trim().length > 0);
  if (count > 0 && tag) {
    return t('mobile.card.episodesWithGenre', { count, genre: tag });
  }
  if (count > 0) return t('mobile.card.episodes', { count });
  return tag;
}

function entryProgress(entry: LibraryItem) {
  if ('favorite_at' in entry) return undefined;
  const duration = entry.duration ?? 0;
  return duration > 0
    ? Math.min(100, ((entry.position ?? 0) / duration) * 100)
    : undefined;
}

const localDay = (value: Date) => {
  const year = String(value.getFullYear()).padStart(4, '0');
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

function durationLabel(ms: number) {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return t('history.stats.duration.minutes', { minutes });
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest
    ? t('history.stats.duration.hoursMinutes', { hours, rest })
    : t('history.stats.duration.hours', { hours });
}

function SelectRow(props: {
  title: string;
  meta: string;
  cover?: string;
  divided: boolean;
  selected: boolean;
  disabled?: boolean;
  testID?: string;
  selectTestID?: string;
  onPress: () => void;
}) {
  return (
    <MobileListRow
      divided={props.divided}
      testID={props.testID}
      title={props.title}
      meta={props.meta}
      cover={props.cover}
      hideChevron
      leading={
        <View
          testID={props.selectTestID}
          role='checkbox'
          accessibilityLabel={props.title}
          accessibilityState={{ checked: props.selected }}
          class='items-center justify-center'
          style={{
            width: 22,
            height: 22,
            borderRadius: MOBILE_PILL,
            borderWidth: props.selected ? 0 : 1.5,
            borderColor: mobileColor('border'),
            backgroundColor: props.selected ? mobileColor('primary') : mobileColor('card'),
          }}
        >
          <If when={props.selected}>
            <Icon icon={Check} size={13} class='text-primary-foreground' />
          </If>
        </View>
      }
      onPress={props.onPress}
    />
  );
}

function ManageRow(props: {
  page: ReturnType<typeof createHistoryPageState>;
  item: LibraryItem;
  divided: boolean;
}) {
  const item = props.item;
  const id = () => props.page.identity(item);
  const selected = () => props.page.selected().has(id());
  const title = dramaTitle(item.drama.title);
  const meta = entryMeta(item) || historyLabel(item, props.page.providerName(item));
  return (
    <SelectRow
      divided={props.divided}
      testID={historyItemTestID(item)}
      selectTestID={historyItemTestID(item, 'history-select')}
      title={title}
      meta={meta}
      cover={item.drama.cover_fallback || item.drama.cover}
      selected={selected()}
      disabled={!props.page.available()}
      onPress={() => {
        if (props.page.available()) props.page.select(id(), !selected());
      }}
    />
  );
}

export function Library(props: { store: Store }) {
  const presentation = useMobilePresentation();
  const page = createHistoryPageState(props);
  const gridWidth = signal(0);
  const otherManaging = signal(false);
  const reservationMode = signal<'upcoming' | 'online'>('upcoming');
  const followingSelected = signal<ReadonlySet<string>>(new Set());
  const reservationSelected = signal<ReadonlySet<string>>(new Set());
  const batchBusy = signal(false);
  const confirmCancel = signal<'following' | 'reservations' | undefined>(undefined);
  const landscape = () => isLandscapePhone();
  const favoriteColumns = () => landscape() ? 4 : 2;
  const favoriteWidth = () => {
    const width = gridWidth();
    const count = favoriteColumns();
    return width > 0 ? (width - 12 * (count - 1)) / count : '48%' as const;
  };
  const emptyHeight = () => landscape() ? 292 : undefined;
  const entries = () => page.entries();
  const tab = () => presentation.libraryTab() as LibraryTab;
  const historyTab = () => tab() === 'history';
  const favoritesTab = () => tab() === 'favorites';
  const followingTab = () => tab() === 'following';
  const reservationsTab = () => tab() === 'reservations';
  const libraryLoading = () => props.store.library.loading() && entries().length === 0;
  const libraryError = () =>
    props.store.library.error() && entries().length === 0
      ? resolveText(errorMessage(props.store.library.error(), 'errors.operation.recordLoad'))
      : undefined;
  const signedIn = () => props.store.account()?.logged_in === true;
  const followItems = () => props.store.follow.snapshot()?.items ?? [];
  const allReservationItems = () => props.store.reservations.snapshot()?.items ?? [];
  const upcomingReservations = () => allReservationItems().filter((item) => !item.online);
  const reservationItems = () =>
    allReservationItems().filter((item) => item.online === (reservationMode() === 'online'));
  const reservationPending = (
    item: typeof reservationItems extends () => (infer T)[] ? T : never,
  ) =>
    JSON.stringify(props.store.reservations.mutation()?.target)
    === JSON.stringify(reservationItemTarget(item));
  const libraryTabs = () => historyTab() || favoritesTab();
  const manageActive = () => (libraryTabs() ? !!page.managing() : otherManaging());
  const canManage = () =>
    libraryTabs()
      ? page.enabled() && (manageActive() || entries().length > 0)
      : signedIn()
        && (manageActive()
          || (followingTab()
            ? followItems().length > 0
            : reservationMode() === 'upcoming' && upcomingReservations().length > 0));
  const selectedFollowing = () => {
    const ids = new Set(followItems().map((item) => item.series_id));
    return new Set([...followingSelected()].filter((id) => ids.has(id)));
  };
  const selectedReservations = () => {
    const ids = new Set(upcomingReservations().map(reservationItemId));
    return new Set([...reservationSelected()].filter((id) => ids.has(id)));
  };
  const selectedIds = () =>
    libraryTabs()
      ? page.selectedIds()
      : followingTab()
      ? [...selectedFollowing()]
      : [...selectedReservations()];
  const availableIds = () =>
    libraryTabs()
      ? page.availableIds()
      : followingTab()
      ? followItems().map((item) => item.series_id)
      : upcomingReservations().map(reservationItemId);
  const allSelected = () =>
    availableIds().length > 0 && selectedIds().length === availableIds().length;
  const select = (id: string, checked: boolean) => {
    if (libraryTabs()) {
      page.select(id, checked);
      return;
    }
    const source = followingTab() ? selectedFollowing() : selectedReservations();
    const next = new Set(source);
    if (checked) next.add(id);
    else next.delete(id);
    if (followingTab()) followingSelected.set(next);
    else reservationSelected.set(next);
  };
  const selectAll = (checked: boolean) => {
    if (libraryTabs()) {
      page.selectAll(checked);
      return;
    }
    const next = new Set(checked ? availableIds() : []);
    if (followingTab()) followingSelected.set(next);
    else reservationSelected.set(next);
  };
  const toggleManage = () => {
    props.store.noteFocusIntent();
    if (libraryTabs()) {
      void page.toggleManaging();
      return;
    }
    followingSelected.set(new Set());
    reservationSelected.set(new Set());
    otherManaging.set(!otherManaging());
  };
  const changeTab = (value: string) => {
    const next = value as LibraryTab;
    if (next === tab()) return;
    props.store.noteFocusIntent();
    followingSelected.set(new Set());
    reservationSelected.set(new Set());
    otherManaging.set(false);
    if (libraryTabs() && page.managing()) void page.toggleManaging();
    if (next === 'reservations') reservationMode.set('upcoming');
    presentation.setLibraryTab(next);
    if ((next === 'history' || next === 'favorites') && page.category() !== next) {
      page.changeKind(next);
    }
  };
  const changeReservationMode = (value: string) => {
    const next = value === 'online' ? 'online' : 'upcoming';
    if (next === reservationMode()) return;
    props.store.noteFocusIntent();
    otherManaging.set(false);
    reservationSelected.set(new Set());
    reservationMode.set(next);
  };
  // Real weekly summary for the history tab: the same device statistics the Stats page owns.
  effect(() => {
    if (historyTab() && page.present()) void props.store.watchStatistics.ensure();
  });
  effect(() => {
    presentation.setLibraryManaging(manageActive() && page.present());
  });
  cleanup(() => presentation.setLibraryManaging(false));
  const weekDays = () => {
    const snapshot = props.store.watchStatistics.snapshot();
    const values = new Map((snapshot?.days ?? []).map((day) => [day.day, day.duration_ms]));
    const today = new Date();
    return Array.from({ length: 7 }, (_, index) => {
      const value = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - index));
      return { day: localDay(value), ms: values.get(localDay(value)) ?? 0 };
    });
  };
  const weekTotal = () => weekDays().reduce((sum, day) => sum + day.ms, 0);
  const streak = () => {
    const snapshot = props.store.watchStatistics.snapshot();
    if (!snapshot) return 0;
    const days = new Set(snapshot.days.filter((day) => day.duration_ms > 0).map((day) => day.day));
    const cursor = new Date();
    let count = 0;
    // A streak still counts when today hasn't started watching yet.
    if (!days.has(localDay(cursor))) cursor.setDate(cursor.getDate() - 1);
    while (days.has(localDay(cursor))) {
      count++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return count;
  };
  const maxWeek = () => Math.max(1, ...weekDays().map((day) => day.ms));
  const showTabCounts = () => fontScale() <= 1.1 && windowSize().width >= 380;
  const tabs = () => [
    {
      value: 'history',
      label: t('mobile.library.history'),
      count: showTabCounts() ? String(props.store.entries().length) : undefined,
      testID: 'library-tab-history',
    },
    {
      value: 'favorites',
      label: t('mobile.library.favorites'),
      count: showTabCounts() ? String(props.store.favorites().length) : undefined,
      testID: 'library-tab-favorites',
    },
    {
      value: 'following',
      label: t('mobile.library.following'),
      count: showTabCounts() ? String(followItems().length) : undefined,
      testID: 'library-tab-following',
    },
    {
      value: 'reservations',
      label: t('mobile.library.reservations'),
      count: showTabCounts() ? String(reservationItems().length) : undefined,
      testID: 'library-tab-reservations',
    },
  ];
  const historyContent = () => (
    <>
      <If when={historyTab() && !page.managing() && entries().length > 0}>
        <View
          testID='library-stats-summary'
          role='button'
          accessibilityLabel={t('mobile.library.statsAction')}
          onPress={() => props.store.openStats()}
          class='active:opacity-90'
          style={mobileCardStyle({ radius: MOBILE_RADIUS.card })}
        >
          <View
            class='flex-row items-center'
            style={{ gap: 12, paddingHorizontal: 16, paddingVertical: 14 }}
          >
            <View
              class='items-center justify-center shrink-0'
              style={{
                width: 38,
                height: 38,
                borderRadius: MOBILE_RADIUS.iconTile,
                backgroundColor: mobileColor('accent'),
              }}
            >
              <Icon icon={Clock} size={18} class='text-accent-foreground' />
            </View>
            <View class='flex-1 min-w-0' style={{ gap: 1 }}>
              <MobileText role='caption' tone='muted'>
                {t('mobile.library.statsWeek', { days: streak() })}
              </MobileText>
              <MobileText role='section' weight='bold'>
                {durationLabel(weekTotal())}
              </MobileText>
            </View>
            <View class='flex-row items-end' style={{ gap: 3, height: 24 }}>
              <Each of={weekDays()} key={(day) => day.day}>
                {(day) => (
                  <View
                    style={{
                      width: 5,
                      height: Math.max(4, Math.round((day().ms / maxWeek()) * 24)),
                      borderRadius: 2,
                      backgroundColor: day().day === localDay(new Date())
                        ? mobileColor('primary')
                        : mobileColor('mobile-accent-soft-2'),
                    }}
                  />
                )}
              </Each>
            </View>
            <Icon icon={ChevronRight} size={16} class='text-muted-foreground' />
          </View>
        </View>
      </If>
      <If when={page.otherBusy()}>
        <Notice message={t('library.otherBusy')} />
      </If>
      <If when={page.operationMessage() || page.localError()}>
        <HistoryOperation page={page}>
          <If when={page.operationMessage()}>
            <Notice message={page.operationMessage()} />
          </If>
          <If when={page.localError()}>
            <Notice error message={page.localError()} />
          </If>
        </HistoryOperation>
      </If>
      <If when={libraryLoading()}>
        <View
          testID='library-pending'
          style={[
            mobileCardStyle({ radius: MOBILE_RADIUS.cardLarge }),
            { padding: 24, alignItems: 'center' },
          ]}
        >
          <MobileText role='body' tone='muted'>
            {t(favoritesTab() ? 'library.loading.favorites' : 'library.loading.history')}
          </MobileText>
        </View>
      </If>
      <If when={!!libraryError()}>
        <Notice error message={libraryError() ?? ''} retry={props.store.library.refetch} />
      </If>
      <If when={!libraryLoading() && !libraryError() && entries().length === 0}>
        <MobileEmpty
          icon={favoritesTab() ? Heart : Clock}
          title={t(
            favoritesTab()
              ? 'mobile.library.emptyFavoritesTitle'
              : 'mobile.library.emptyHistoryTitle',
          )}
          description={t(
            favoritesTab()
              ? 'mobile.library.emptyFavoritesText'
              : 'mobile.library.emptyHistoryText',
          )}
          actionLabel={t('mobile.library.goDiscover')}
          onAction={() => props.store.navigate('discover')}
          minHeight={emptyHeight()}
          testID='library-empty'
        />
      </If>
      <If when={entries().length > 0 && favoritesTab() && !page.managing()}>
        <View
          testID='favorites-grid'
          class='flex-row flex-wrap'
          style={{ columnGap: 12, rowGap: landscape() ? 14 : 18 }}
          onLayout={({ bounds }) => gridWidth.set(bounds.size.width)}
        >
          <Each of={entries()} key={(entry) => page.identity(entry)}>
            {(entry) => {
              const item = entry();
              return (
                <MobilePosterCard
                  density='wide'
                  width={favoriteWidth()}
                  favorite
                  title={dramaTitle(item.drama.title)}
                  cover={item.drama.cover_fallback || item.drama.cover}
                  caption={favoriteCaption(item)}
                  testID={historyItemTestID(item)}
                  onPress={() => void page.openDetail(item)}
                />
              );
            }}
          </Each>
        </View>
      </If>
      <If when={entries().length > 0 && (!favoritesTab() || page.managing())}>
        <MobileCardGroup testID='history-list'>
          <Each of={entries()} key={(entry) => `${page.category()}:${page.identity(entry)}`}>
            {(entry) => {
              const item = entry();
              const divided = () => entries().indexOf(item) > 0;
              const normalRow = (
                <MobileListRow
                  divided={divided()}
                  testID={historyItemTestID(item)}
                  title={dramaTitle(item.drama.title)}
                  meta={entryMeta(item)}
                  cover={item.drama.cover_fallback || item.drama.cover}
                  progress={entryProgress(item)}
                  accessibilityLabel={historyLabel(item, page.providerName(item))}
                  trailing={!favoritesTab()
                    ? (
                      <MobileIconButton
                        icon={Play}
                        label={t('episode.start.continue', {
                          episode: 'favorite_at' in item ? 1 : (item.episode ?? 1),
                        })}
                        variant='accent'
                        size='sm'
                        testID={historyItemTestID(item, 'resume')}
                        onPress={() => void props.store.watch(item.drama)}
                      />
                    )
                    : undefined}
                  onPress={() => void page.openDetail(item)}
                />
              );
              return (
                <If when={page.managing()} else={normalRow}>
                  <ManageRow page={page} item={item} divided={divided()} />
                </If>
              );
            }}
          </Each>
        </MobileCardGroup>
      </If>
      <HistoryConfirmation page={page} />
    </>
  );

  const followingContent = () => (
    <>
      <If when={!signedIn()}>
        <MobileSignedOut
          store={props.store}
          subject='following'
          benefit={t('following.benefit')}
          minHeight={emptyHeight()}
          testID='library-following-signed-out'
          loginTestID='library-following-login'
        />
      </If>
      <If when={signedIn() && props.store.follow.loading() && !props.store.follow.snapshot()}>
        <View style={[mobileCardStyle({ radius: MOBILE_RADIUS.cardLarge }), { padding: 24 }]}>
          <MobileText role='body' tone='muted'>{t('mobile.library.loadingFollowing')}</MobileText>
        </View>
      </If>
      <If when={signedIn() && !!props.store.follow.error()}>
        <Notice
          error
          message={props.store.follow.error()}
          retry={() => void props.store.follow.retry()}
        />
      </If>
      <If when={signedIn() && !!props.store.follow.snapshot() && !followItems().length}>
        <MobileEmpty
          icon={Bell}
          title={t('mobile.library.emptyFollowingTitle')}
          description={t('mobile.library.emptyFollowingText')}
          actionLabel={t('mobile.library.goDiscover')}
          onAction={() => props.store.navigate('discover')}
          minHeight={emptyHeight()}
          testID='library-following-empty'
        />
      </If>
      <If when={followItems().length > 0}>
        <MobileCardGroup testID='library-following-list'>
          <Each of={followItems()} key={(item) => item.series_id}>
            {(item) => {
              const title = () =>
                item().drama
                  ? dramaTitle(item().drama!.title)
                  : t('library.contentUnavailable');
              const cover = () =>
                item().drama
                  ? item().drama!.cover_fallback || item().drama!.cover
                  : undefined;
              const normalRow = (
                <MobileCoverRow
                  divided={followItems().indexOf(item()) > 0}
                  testID={`following-row-${item().series_id}`}
                  title={title()}
                  meta={followCaption(item())}
                  cover={cover()}
                  onPress={item().drama ? () => props.store.open(item().drama!) : undefined}
                  trailing={
                    <MobileButton
                      variant='outline'
                      size='sm'
                      label={t('following.action.unfollow')}
                      testID={`following-cancel-${item().series_id}`}
                      disabled={props.store.follow.busy() || props.store.follow.stale()
                        || !props.store.follow.snapshot()}
                      loading={props.store.follow.mutation()?.series_id === item().series_id
                        && props.store.follow.mutation()?.state === 'pending'}
                      onPress={() => {
                        void props.store.follow.set(item().series_id, false).catch(() => {});
                      }}
                    />
                  }
                />
              );
              return (
                <If when={otherManaging()} else={normalRow}>
                  <SelectRow
                    divided={followItems().indexOf(item()) > 0}
                    testID={`following-row-${item().series_id}`}
                    selectTestID={`following-select-${item().series_id}`}
                    title={title()}
                    meta={followCaption(item())}
                    cover={cover()}
                    selected={selectedFollowing().has(item().series_id)}
                    onPress={() =>
                      select(item().series_id, !selectedFollowing().has(item().series_id))}
                  />
                </If>
              );
            }}
          </Each>
        </MobileCardGroup>
      </If>
    </>
  );

  const reservationsContent = () => (
    <>
      <If when={!signedIn()}>
        <MobileSignedOut
          store={props.store}
          subject='reservations'
          benefit={t('reminders.benefit')}
          testID='library-reservations-signed-out'
          loginTestID='library-reservations-login'
        />
      </If>
      <If
        when={signedIn() && props.store.reservations.loading()
          && !props.store.reservations.snapshot()}
      >
        <View style={[mobileCardStyle({ radius: MOBILE_RADIUS.cardLarge }), { padding: 24 }]}>
          <MobileText role='body' tone='muted'>
            {t('mobile.library.loadingReservations')}
          </MobileText>
        </View>
      </If>
      <If when={signedIn() && !!props.store.reservations.error()}>
        <Notice
          error
          message={props.store.reservations.error()}
          retry={() => void props.store.reservations.retry()}
        />
      </If>
      <If
        when={signedIn() && !!props.store.reservations.snapshot() && !reservationItems().length}
      >
        <MobileEmpty
          icon={CalendarIcon}
          title={t(
            reservationMode() === 'online'
              ? 'mobile.library.emptyOnlineReservationsTitle'
              : 'mobile.library.emptyReservationsTitle',
          )}
          description={t(
            reservationMode() === 'online'
              ? 'mobile.library.emptyOnlineReservationsText'
              : 'mobile.library.emptyReservationsText',
          )}
          actionLabel={reservationMode() === 'upcoming'
            ? t('mobile.library.goDiscover')
            : undefined}
          onAction={() => props.store.navigate('discover')}
          minHeight={emptyHeight()}
          testID={reservationMode() === 'online'
            ? 'library-online-reservations-empty'
            : 'library-reservations-empty'}
        />
      </If>
      <If when={reservationItems().length > 0}>
        <MobileCardGroup testID='library-reservations-list'>
          <Each of={reservationItems()} key={reservationItemId}>
            {(item) => {
              const id = () => reservationItemId(item());
              const title = () =>
                item().title || (item().drama ? dramaTitle(item().drama!.title) : '');
              const cover = () => item().cover_fallback || item().cover;
              const normalRow = (
                <MobileCoverRow
                  divided={reservationItems().indexOf(item()) > 0}
                  testID={`library-reservation-${id()}`}
                  title={title()}
                  meta={reservationPublishLabel(item())}
                  cover={cover()}
                  onPress={item().drama ? () => props.store.open(item().drama!) : undefined}
                  trailing={reservationMode() === 'online'
                    ? (
                      <Icon
                        icon={ChevronRight}
                        size={16}
                        class='text-muted-foreground'
                      />
                    )
                    : (
                      <If when={!!item().reservation_id}>
                        <MobileButton
                          variant='outline'
                          size='sm'
                          label={t('reminders.action.cancel')}
                          testID={`reservations-cancel-${id()}`}
                          disabled={props.store.reservations.loading()
                            || props.store.reservations.busy()
                            || props.store.reservations.stale()}
                          loading={reservationPending(item())}
                          onPress={() =>
                            void props.store.reservations.set(reservationItemTarget(item()), false)}
                        />
                      </If>
                    )}
                />
              );
              return (
                <If
                  when={otherManaging() && reservationMode() === 'upcoming'}
                  else={normalRow}
                >
                  <SelectRow
                    divided={reservationItems().indexOf(item()) > 0}
                    testID={`library-reservation-${id()}`}
                    selectTestID={`reservation-select-${id()}`}
                    title={title()}
                    meta={reservationPublishLabel(item())}
                    cover={cover()}
                    selected={selectedReservations().has(id())}
                    onPress={() => select(id(), !selectedReservations().has(id()))}
                  />
                </If>
              );
            }}
          </Each>
        </MobileCardGroup>
      </If>
    </>
  );

  const selectedCount = () => selectedIds().length;
  const removeSelected = () => {
    if (libraryTabs()) {
      page.removeSelected();
      return;
    }
    if (batchBusy() || !selectedIds().length) return;
    props.store.noteFocusIntent();
    confirmCancel.set(followingTab() ? 'following' : 'reservations');
  };
  const confirmRemoveSelected = async () => {
    const kind = confirmCancel();
    const ids = selectedIds();
    if (!kind || batchBusy() || !ids.length) {
      confirmCancel.set(undefined);
      return;
    }
    batchBusy.set(true);
    try {
      if (kind === 'following') {
        for (const id of ids) {
          await props.store.follow.set(id, false);
          if (followItems().some((item) => item.series_id === id)) break;
          if (props.store.follow.stale() || props.store.follow.mutation()) break;
        }
        followingSelected.set(new Set());
        if (!followItems().length) otherManaging.set(false);
      } else {
        for (const id of ids) {
          const item = allReservationItems().find((entry) => reservationItemId(entry) === id);
          if (!item) break;
          await props.store.reservations.set(reservationItemTarget(item), false);
          if (allReservationItems().some((entry) => reservationItemId(entry) === id)) break;
          if (props.store.reservations.stale() || props.store.reservations.mutation()) break;
        }
        reservationSelected.set(new Set());
        if (!upcomingReservations().length) otherManaging.set(false);
      }
    } finally {
      batchBusy.set(false);
      confirmCancel.set(undefined);
    }
  };
  const deleteLabel = () =>
    followingTab()
      ? t('following.action.unfollow')
      : reservationsTab()
      ? t('reminders.action.cancel')
      : t('mobile.library.delete');
  return (
    <View class='flex-1 min-h-0'>
      <PageScroll
        testID='history-page'
        rail
        gap={landscape() ? 12 : 22}
        bottomInset={landscape() && manageActive() ? 72 : 0}
        onScrollSettled={page.captureAnchor}
      >
        <If
          when={landscape()}
          else={
            <>
              <View class='flex-row items-center justify-between' style={{ gap: 12 }}>
                <MobileText role='page'>{t('mobile.tabs.library')}</MobileText>
                <If when={canManage()}>
                  <MobileTextButton
                    testID='history-manage'
                    label={t(manageActive() ? 'library.action.done' : 'library.action.manage')}
                    disabled={!canManage() && !manageActive()}
                    onPress={toggleManage}
                  />
                </If>
              </View>
              <MobileSectionTabs
                accessibilityLabel={t('library.tabs.label')}
                value={tab()}
                onChange={changeTab}
                overflow='menu'
                testID='library-tabs'
                items={tabs()}
              />
            </>
          }
        >
          <View class='flex-row items-center' style={{ gap: 20, height: 44 }}>
            <MobileText role='page'>{t('mobile.tabs.library')}</MobileText>
            <View class='flex-1 min-w-0'>
              <MobileSectionTabs
                accessibilityLabel={t('library.tabs.label')}
                value={tab()}
                onChange={changeTab}
                overflow='menu'
                testID='library-tabs'
                items={tabs()}
              />
            </View>
            <If when={canManage()}>
              <MobileTextButton
                testID='history-manage'
                label={t(manageActive() ? 'library.action.done' : 'library.action.manage')}
                disabled={!canManage() && !manageActive()}
                onPress={toggleManage}
              />
            </If>
          </View>
        </If>
        <If when={reservationsTab() && signedIn()}>
          <MobileSegmented
            accessibilityLabel={t('mobile.library.reservationMode')}
            testID='library-reservation-mode'
            value={reservationMode()}
            onChange={changeReservationMode}
            options={[
              {
                value: 'upcoming',
                label: t('reminders.mode.upcoming'),
                testID: 'library-reservation-mode-upcoming',
              },
              {
                value: 'online',
                label: t('reminders.mode.online'),
                testID: 'library-reservation-mode-online',
              },
            ]}
          />
        </If>
        <If when={libraryTabs()}>
          <If when={page.providerOptions().length > 1}>
            <MobileProviderFilter
              value={page.providerFilter()}
              items={page.providerOptions()}
              onChange={(value) => {
                props.store.noteFocusIntent();
                page.changeProvider(value);
              }}
              testID='history-provider'
            />
          </If>
          <LibrarySyncNotice
            store={props.store}
            active={page.present()}
            testID='history-library-sync'
          />
        </If>
        <If when={historyTab() || favoritesTab()}>{historyContent()}</If>
        <If when={followingTab()}>{followingContent()}</If>
        <If when={reservationsTab()}>{reservationsContent()}</If>
      </PageScroll>
      <If when={manageActive()}>
        <View
          testID='library-manage-bar'
          style={{
            position: 'absolute',
            left: landscape() ? 96 : 20,
            right: 20,
            bottom: 0,
            paddingBottom: `calc(env(safe-area-inset-bottom) + ${landscape() ? 14 : 28}px)`,
            zIndex: 55,
          }}
        >
          <MobileGlass
            radius={MOBILE_PILL}
            style={{
              height: 58,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingLeft: 20,
              paddingRight: 8,
              gap: 12,
            }}
          >
            <MobileTextButton
              tone='ink'
              label={t(allSelected() ? 'mobile.library.deselectAll' : 'mobile.library.selectAll')}
              testID='history-select-all'
              disabled={batchBusy() || !availableIds().length}
              onPress={() => selectAll(!allSelected())}
            />
            <MobileText role='meta' weight='semibold' testID='history-selected-count'>
              {t('mobile.library.selectedCount', { count: selectedCount() })}
            </MobileText>
            <MobileButton
              variant='accent'
              size='sm'
              label={deleteLabel()}
              testID='history-delete-selected'
              loading={batchBusy()}
              disabled={!selectedCount()}
              style={{ height: 48, paddingHorizontal: 18 }}
              onPress={() => void removeSelected()}
            />
          </MobileGlass>
        </View>
      </If>
      <ConfirmDialog
        open={!!confirmCancel()}
        testID='library-batch-confirm'
        destructive
        title={confirmCancel() === 'following'
          ? t('mobile.library.confirmUnfollowTitle', { count: selectedCount() })
          : t('mobile.library.confirmReservationsTitle', { count: selectedCount() })}
        description={confirmCancel() === 'following'
          ? t('mobile.library.confirmUnfollowDescription')
          : t('mobile.library.confirmReservationsDescription')}
        confirmLabel={confirmCancel() === 'following'
          ? t('following.action.unfollow')
          : t('reminders.action.cancel')}
        pending={batchBusy()}
        onOpenChange={({ open }) => {
          if (!open && !batchBusy()) confirmCancel.set(undefined);
        }}
        onConfirm={() => void confirmRemoveSelected()}
      />
    </View>
  );
}
