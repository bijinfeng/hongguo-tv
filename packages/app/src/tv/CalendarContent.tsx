import { Button, Skeleton } from 'nsh-ui';
import {
  CardControl,
  CardControls,
  compactPosterWidth,
  ContentArrival,
  controlMetrics,
  Cover,
  DateChoice,
  ExpandableText,
  LabeledChoiceList,
  Notice,
  PosterCard,
  posterCoverHeight,
  SkeletonRegion,
  space,
  tvFocusClass,
  tvSpace,
  UiText,
} from '../../../ui/src/tv';
import {
  cleanup,
  effect,
  type JSX,
  keymap,
  List,
  type ListRef,
  locale,
  platform,
  Scroll,
  type ScrollRef,
  signal,
  View,
  type ViewRef,
} from 'nsh';
import { t } from 'nsh/i18n';
import { calendarItemId, calendarPublishLabel, type ReleaseCalendar } from '../calendar';
import { LoadMore } from './LoadMore';
import { collectionTargetVisible } from '../collection-visibility';
import { tvColumns } from './layout';
import { ReservationAction, ReservationNotice, type ReservationStore } from './ReservationAction';
import { dramaTitle } from '../content-labels';
import type { CalendarItem, Drama } from '../../../core-client/src/index';

const chinaDate = (value: string) =>
  new Date(`${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}T12:00:00+08:00`);
const weekdayLabel = (value: string) =>
  new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Shanghai', weekday: 'short' }).format(
    chinaDate(value),
  );

/** This target owns the calendar frame, announcements, list cursor and return-focus lifecycle. */
export function CalendarContent(props: {
  calendar: ReleaseCalendar;
  active: boolean;
  onOpen: (drama: Drama, restore: () => void) => void;
  onSource: (restore: () => void) => void;
  onNavigate: () => void;
  focusGuard: () => () => boolean;
  onPrimary?: (ref: ViewRef) => void;
  onRegisterBack: (handler: () => boolean) => () => void;
  reservation?: ReservationStore;
  sourceFilter?: JSX.Element;
}) {
  const calendar = props.calendar;
  // Selection opens this target's announcement; provider snapshots contain only query data.
  const selectedItem = signal<{ key: string; id: string } | undefined>(undefined);
  const selectedId = () => {
    const selected = selectedItem();
    return selected?.key === calendar.key() ? selected.id : '';
  };
  const width = signal(0);
  const dateContentHeight = signal(0);
  const announcementFocused = signal(false);
  const refs = new Map<string, ViewRef>();
  const dateRefs = new Map<string, ViewRef>();
  const anchors = new Map<string, { id: string; offset: number }>();
  let list: ListRef | undefined;
  let primary: ViewRef | undefined;
  let newMode: ViewRef | undefined;
  let more: ViewRef | undefined;
  let closeAnnouncement: ViewRef | undefined;
  let announcementScroll: ScrollRef | undefined;
  let announcementOffset = 0;
  let announcementViewport = 0;
  let announcementFrame = 0;
  let frame = 0;
  let cardFrame = 0;
  let cardIntent:
    | { key: string; id: string; owns: () => boolean; restorePosition: boolean; checked: boolean }
    | undefined;
  let moreFrame = 0;
  let moreIntent: { key: string; owns: () => boolean } | undefined;
  let disposed = false;
  let positionRevision = 0;
  let previous = calendar.key();
  const columns = () => tvColumns('collection', width() - 12);
  const cardWidth = () => Math.max(1, (width() - 12 - 16 * Math.max(0, columns() - 1)) / columns());
  const cardRenderWidth = () => compactPosterWidth(cardWidth());
  const coverSize = () => ({ width: 50, height: 70 });
  const items = () => calendar.data()?.items ?? [];
  const emptyMessage = () =>
    calendar.data()?.has_more
      ? t('calendar.empty.page')
      : calendar.mode() === 'new'
      ? t('calendar.empty.new')
      : t('calendar.empty.day');
  /** Where the reader is, read once per settled gesture. A parent-viewport grid hands the gesture
   * to the page, so the page calls this; TV keeps its own scroll and calls it from there. */
  const capturePosition = () => {
    if (!props.active || disposed) return;
    const key = calendar.key();
    const revision = positionRevision;
    const owns = props.focusGuard();
    const data = calendar.data();
    const snapshot = data?.items;
    const rowSize = columns();
    void list?.measureScrollPosition().then((position) => {
      if (
        !disposed
        && props.active
        && owns()
        && revision === positionRevision
        && key === calendar.key()
        && rowSize === columns()
        && snapshot === calendar.data()?.items
        && position
      ) {
        const item = snapshot?.[position.index * rowSize];
        if (item) anchors.set(key, { id: calendarItemId(item), offset: position.offset });
      }
    });
  };
  const restorePosition = (key: string, source: string | undefined, owns: () => boolean) => {
    if (disposed || !props.active || !owns() || key !== calendar.key()) return;
    const anchor = anchors.get(key);
    const id = source ?? anchor?.id;
    const index = items().findIndex((item) => calendarItemId(item) === id);
    if (index >= 0) {
      const rowSize = columns();
      list?.scrollToIndex({
        index: Math.floor(index / rowSize),
        viewPosition: source ? 0.5 : 0,
        viewOffset: source ? 0 : -(anchor?.offset ?? 0),
        animated: false,
      });
    }
  };
  const focusPrimary = () => {
    if (props.active && !disposed) primary?.focus();
  };
  const focusNew = () => {
    if (props.active && !disposed) newMode?.focus();
  };
  const restoreCard = () => {
    cancelAnimationFrame(cardFrame);
    cardFrame = requestAnimationFrame(() => {
      const intent = cardIntent;
      if (!intent) return;
      if (disposed || !props.active || intent.key !== calendar.key() || !intent.owns()) {
        cardIntent = undefined;
        return;
      }
      if (intent.restorePosition) {
        intent.restorePosition = false;
        restorePosition(intent.key, undefined, intent.owns);
        restoreCard();
        return;
      }
      const ref = refs.get(intent.id);
      if (!ref) {
        restorePosition(intent.key, intent.id, intent.owns);
        return;
      }
      void Promise.all([ref.measure(), list?.measure()]).then(([card, viewport]) => {
        if (cardIntent !== intent || disposed || !props.active || !intent.owns()) return;
        if (
          !card
          || !viewport
          || !collectionTargetVisible(
            card.pagePosition.y,
            card.bounds.size.height,
            viewport.pagePosition.y,
            viewport.bounds.size.height,
            8,
          )
        ) {
          if (!intent.checked) {
            intent.checked = true;
            restorePosition(intent.key, intent.id, intent.owns);
            restoreCard();
          }
          // Retry once, then wait for layout/ref changes without focusing unsettled bounds.
          return;
        }
        ref.focus();
      });
    });
  };
  const source = (id: string) => {
    const key = calendar.key();
    // The card the reader last focused is the return source, even if virtualization had not yet
    // placed it when the page's settled gesture captured a row.
    const anchor = anchors.get(key);
    if (!anchor || anchor.id !== id) anchors.set(key, { id, offset: 0 });
    return () => {
      if (!props.active || disposed || key !== calendar.key()) return;
      cardIntent = { key, id, owns: props.focusGuard(), restorePosition: true, checked: false };
      restoreCard();
    };
  };
  const moreSource = () =>
    props.onSource(() => {
      if (!props.active || disposed) return;
      if (calendar.data()?.has_more) more?.focus();
      else focusPrimary();
    });
  /** One press, one cursor: the same day either appends its next page or retries the failed one. */
  const page = (load: () => void) => {
    props.onNavigate();
    more?.focus();
    moreSource();
    moreIntent = { key: calendar.key(), owns: props.focusGuard() };
    load();
  };
  const append = () => page(() => calendar.loadMore());
  const retryMore = () => page(() => calendar.retry());
  const moreSlot = () => (
    <If when={calendar.data()?.has_more && !announcement()}>
      <LoadMore
        testID='calendar-more'
        buttonClass={tvFocusClass()}
        // The lane's bottom edge is the viewport; extra footer padding pushed the action's
        // lower edge past it on Android. The list's own row gap supplies the separation.
        buttonRef={(ref) => {
          more = ref;
        }}
        onFocus={moreSource}
        pending={calendar.loading()}
        error={calendar.error()}
        onLoadMore={append}
        onRetry={retryMore}
        onFocusedRemoval={platform.os === 'macos'
          ? () => {
            if (!calendar.data()?.has_more && !calendar.error()) focusPrimary();
          }
          : undefined}
      />
    </If>
  );
  effect(() => {
    const key = calendar.key();
    positionRevision++;
    if (key !== previous) {
      previous = key;
      selectedItem.set(undefined);
      announcementFocused.set(false);
      cancelAnimationFrame(announcementFrame);
      cardIntent = undefined;
      if (!anchors.has(key)) {
        // A parent-viewport list cannot own the page offset. Reset the page itself when a date or
        // mode has no cached reading position; TV keeps the reset in its bounded lane.
        list?.scrollToOffset({ offset: 0, animated: false });
      }
    }
    if (!props.active) {
      cardIntent = undefined;
      return;
    }
    const owns = props.focusGuard();
    cancelAnimationFrame(frame);
    // A parent-viewport list can mount its rows after the first frame; put the anchor back once
    // more before the reader's next gesture. The guard prevents an old frame from taking focus or
    // moving the page after a newer navigation intent.
    frame = requestAnimationFrame(() => {
      restorePosition(key, undefined, owns);
      frame = requestAnimationFrame(() => restorePosition(key, undefined, owns));
    });
  });
  effect(() => {
    if (calendar.loading()) return;
    const intent = moreIntent;
    moreIntent = undefined;
    if (!intent) return;
    cancelAnimationFrame(moreFrame);
    moreFrame = requestAnimationFrame(() => {
      if (disposed || !props.active || intent.key !== calendar.key() || !intent.owns()) return;
      if (calendar.data()?.has_more) more?.focus();
      else focusPrimary();
    });
  });
  cleanup(() => {
    disposed = true;
    cancelAnimationFrame(frame);
    cancelAnimationFrame(cardFrame);
    cancelAnimationFrame(moreFrame);
    cancelAnimationFrame(announcementFrame);
  });
  const announcement = () =>
    items().find(
      (item) => calendarItemId(item) === selectedId() && item.entry.kind === 'upcoming',
    );
  const dismissAnnouncement = () => {
    if (disposed || !props.active || !announcement()) return false;
    const restore = source(selectedId());
    props.onNavigate();
    selectedItem.set(undefined);
    announcementFocused.set(false);
    cancelAnimationFrame(announcementFrame);
    restore();
    return true;
  };
  cleanup(props.onRegisterBack(dismissAnnouncement));
  effect(() => {
    if (!props.active || !announcement() || !announcementFocused()) return;
    const scroll = (direction: number) => {
      announcementScroll?.scrollTo({
        y: Math.max(0, announcementOffset + direction * announcementViewport * 0.8),
        animated: false,
      });
    };
    cleanup(
      keymap.bind(
        {
          down: () => scroll(1),
          up: () => scroll(-1),
          pagedown: () => scroll(1),
          pageup: () => scroll(-1),
          home: () => announcementScroll?.scrollTo({ y: 0, animated: false }),
          end: () => announcementScroll?.scrollToEnd({ animated: false }),
        },
        { when: 'notEditing', repeat: true },
      ),
    );
  });
  const title = (item: CalendarItem) =>
    item.entry.kind === 'released' ? dramaTitle(item.entry.drama.title) : item.entry.title;
  const cover = (item: CalendarItem) =>
    item.entry.kind === 'released'
      ? item.entry.drama.cover_fallback || item.entry.drama.cover
      : item.entry.cover_fallback || item.entry.cover;
  const intro = (item: CalendarItem) => (item.entry.kind === 'upcoming' ? item.entry.intro : '');
  const dayLabel = (value: string) => {
    if (value === calendar.schema()?.current_date) return t('calendar.day.today');
    return weekdayLabel(value);
  };
  const caption = (item: CalendarItem) =>
    item.entry.kind === 'upcoming'
      ? calendarPublishLabel(item)
      : item.publish_text
        || (item.entry.drama.episode_count
          ? t('calendar.card.episodes', { count: item.entry.drama.episode_count })
          : t('calendar.card.released'));
  const body = () => (
    <>
      <View class='flex-row flex-wrap items-center justify-between gap-3'>
        <View class='flex-row flex-wrap items-center' style={{ gap: space('sm') }}>
          <UiText role='page'>{t('nav.releases')}</UiText>
          {props.sourceFilter}
        </View>
        <View>
          <CardControls
            label={t('calendar.mode.label')}
            onNavigate={props.onNavigate}
            gap={space('sm')}
          >
            <CardControl
              enabled={() => true}
              render={(control) => (
                <Button
                  variant='outline'
                  class={tvFocusClass('chip')}
                  testID='calendar-mode-calendar'
                  selected={calendar.mode() === 'calendar'}
                  onPress={() => {
                    props.onNavigate();
                    primary?.focus();
                    calendar.setMode('calendar');
                    props.onSource(focusPrimary);
                  }}
                  accessibilityLabel={t('nav.calendar')}
                  ref={(controlNode) => {
                    control.ref(controlNode);
                    ((ref) => {
                      primary = ref;
                      props.onPrimary?.(ref);
                    })(controlNode);
                  }}
                  onFocus={() => {
                    control.onFocus();
                    (() => props.onSource(focusPrimary))();
                  }}
                  onBlur={() => {
                    control.onBlur();
                  }}
                >
                  {t('nav.calendar')}
                </Button>
              )}
            />
            <CardControl
              enabled={() => true}
              render={(control) => (
                <Button
                  variant='outline'
                  class={tvFocusClass('chip')}
                  testID='calendar-mode-new'
                  selected={calendar.mode() === 'new'}
                  onPress={() => {
                    props.onNavigate();
                    newMode?.focus();
                    calendar.setMode('new');
                    props.onSource(focusNew);
                  }}
                  accessibilityLabel={t('nav.newReleases')}
                  ref={(controlNode) => {
                    control.ref(controlNode);
                    ((ref) => {
                      newMode = ref;
                    })(controlNode);
                  }}
                  onFocus={() => {
                    control.onFocus();
                    (() => props.onSource(focusNew))();
                  }}
                  onBlur={() => {
                    control.onBlur();
                  }}
                >
                  {t('nav.newReleases')}
                </Button>
              )}
            />
          </CardControls>
        </View>
      </View>
      <If
        when={calendar.mode() === 'calendar'}
        else={
          /* Three options: every one belongs on the row, on both targets. A remote that opens a
             list for three values pays a modal scope and a reopen to change its mind. */
          <View
            class='rounded-xl bg-surface-subtle'
            style={{ paddingHorizontal: space('md'), paddingVertical: space('xxs') }}
          >
            <LabeledChoiceList
              compactLabel
              title={t('calendar.gender.label')}
              label={t('calendar.gender.label')}
              testID='calendar-gender'
              value={calendar.gender()}
              items={[
                { value: '0', title: t('calendar.gender.all') },
                { value: '1', title: t('calendar.gender.male') },
                { value: '2', title: t('calendar.gender.female') },
              ]}
              onNavigate={props.onNavigate}
              onSource={props.onSource}
              onChange={(value) => {
                props.onNavigate();
                calendar.setGender(value);
              }}
            />
          </View>
        }
      >
        <If when={calendar.schema()?.dates.length}>
          <View class='w-full'>
            <Scroll
              horizontal
              testID='calendar-dates'
              class='rounded-xl bg-surface-subtle'
              style={{
                height: Math.max(controlMetrics().height, dateContentHeight()) + space('md'),
                flexShrink: 0,
              }}
              contentStyle={{
                minWidth: '100%',
                paddingVertical: space('xs'),
                paddingHorizontal: space('xs'),
              }}
            >
              <View
                class='w-full'
                onLayout={({ bounds }) => {
                  dateContentHeight.set(bounds.size.height);
                }}
              >
                <CardControls
                  label={t('calendar.dates.label')}
                  onNavigate={props.onNavigate}
                  class='flex-nowrap w-full'
                  gap={space('sm')}
                >
                  <Each
                    of={Array.from(
                      { length: calendar.schema()?.dates.length ?? 0 },
                      (_, index) => index,
                    )}
                  >
                    {(slot) => {
                      let ref: ViewRef | undefined;
                      const value = () => calendar.schema()!.dates[slot()];
                      effect(() => {
                        const id = value();
                        if (ref) dateRefs.set(id, ref);
                        cleanup(() => {
                          if (dateRefs.get(id) === ref) dateRefs.delete(id);
                        });
                      });
                      const restoreDate = () => {
                        const id = value();
                        return () => {
                          if (props.active && calendar.mode() === 'calendar') {
                            dateRefs.get(id)?.focus();
                          }
                        };
                      };
                      return (
                        <DateChoice
                          value={value()}
                          label={dayLabel(value())}
                          testID={`calendar-date-${value()}`}
                          selected={calendar.effectiveDate() === value()}
                          buttonRef={(node) => {
                            ref = node;
                            dateRefs.set(value(), node);
                          }}
                          onFocus={() => {
                            props.onSource(restoreDate());
                          }}
                          onPress={() => {
                            const restore = restoreDate();
                            props.onNavigate();
                            ref?.focus();
                            calendar.setDate(value());
                            props.onSource(restore);
                          }}
                        />
                      );
                    }}
                  </Each>
                </CardControls>
              </View>
            </Scroll>
          </View>
        </If>
      </If>
      <If when={announcement()}>
        {(item) => (
          <View
            class='rounded-xl bg-surface-subtle flex-1 min-h-0'
            style={{ padding: space('md') }}
            testID='focus-entry-calendar-announcement'
          >
            <ContentArrival class='flex-1 gap-4'>
              <View class='items-end'>
                <Button
                  testID='calendar-announcement-close'
                  class={tvFocusClass()}
                  variant='ghost'
                  ref={(ref) => {
                    closeAnnouncement = ref;
                  }}
                  onFocus={() => announcementFocused.set(true)}
                  onBlur={() => announcementFocused.set(false)}
                  onPress={dismissAnnouncement}
                  accessibilityLabel={t('calendar.announcement.close')}
                >
                  {t('calendar.announcement.close')}
                </Button>
              </View>
              <Scroll
                ref={(ref) => {
                  announcementScroll = ref;
                  announcementOffset = 0;
                }}
                class='flex-1'
                testID='focus-region-calendar-announcement-content'
                focusable
                role='region'
                accessibilityLabel={t('calendar.announcement.region')}
                onFocus={() => announcementFocused.set(true)}
                onBlur={() => announcementFocused.set(false)}
                onLayout={({ bounds }) => {
                  announcementViewport = bounds.size.height;
                }}
                onScroll={({ offset }) => {
                  announcementOffset = offset.y;
                }}
              >
                <View
                  class='flex-row items-start'
                  style={{
                    gap: space('md'),
                    padding: space('md'),
                  }}
                >
                  <View class='shrink-0' style={coverSize()}>
                    <Cover
                      src={cover(item())}
                      title={title(item())}
                      class='w-full h-full'
                    />
                  </View>
                  <View
                    class='flex-1 min-w-0'
                    style={{
                      gap: space('xs'),
                    }}
                  >
                    <UiText role='title'>{title(item())}</UiText>
                    <UiText role='body' tone='muted'>
                      {calendarPublishLabel(item())}
                    </UiText>
                    {/* The action stays above the prose: a long intro must not push 预约 off the
                        first screen. Prose is body copy, not a caption. */}
                    <If when={props.reservation}>
                      {(store) => (
                        <View class='gap-3'>
                          <View class='self-start'>
                            <ReservationAction
                              store={store()}
                              target={item().reservation_id
                                ? { kind: 'item', id: item().reservation_id! }
                                : undefined}
                              active={props.active}
                              testID='calendar-reservation'
                            />
                          </View>
                          <ReservationNotice
                            store={store()}
                            active={props.active}
                            testID='calendar-reservation-state'
                          />
                        </View>
                      )}
                    </If>
                    <If when={intro(item())}>
                      {/* Collapsed with an explicit trigger: the announcement can be long, and
                          docs/calendar-browsing.md requires the whole text to stay readable. */}
                      <ExpandableText
                        testID='calendar-announcement-intro'
                        text={intro(item())}
                        collapsedLines={2}
                        expandLabel={t('calendar.announcement.expand')}
                        collapseLabel={t('calendar.announcement.collapse')}
                      />
                    </If>
                  </View>
                </View>
              </Scroll>
            </ContentArrival>
          </View>
        )}
      </If>
      <If when={calendar.loading() && !calendar.data()}>
        <SkeletonRegion
          label={t('calendar.loading')}
          testID='calendar-pending'
          class='flex-col'
          style={{ gap: space('xs') }}
        >
          <View class='flex-row' style={{ gap: space('sm') }}>
            <Each of={[0, 1, 2]}>
              {() => <Skeleton style={{ width: 120, height: 84 }} />}
            </Each>
          </View>
          <Each of={[0, 1, 2]}>
            {() => (
              <View
                accessibilityElementsHidden
                class='flex-row items-center'
                style={{ gap: space('lg'), paddingVertical: space('sm') }}
              >
                <Skeleton {...coverSize()} style={{ width: undefined, height: undefined }} />
                <View class='flex-1' style={{ gap: space('xs') }}>
                  <Skeleton style={{ width: '45%', height: 20 }} />
                  <Skeleton style={{ width: '30%', height: 14 }} />
                </View>
              </View>
            )}
          </Each>
        </SkeletonRegion>
      </If>
      <If when={calendar.data() && !items().length && !calendar.loading()}>
        <Notice message={emptyMessage()} />
      </If>
      {/* A first load owns this notice and its retry. A continuation keeps the list and states its
          failure next to the action that retries the same cursor, inside the list's footer. */}
      <If when={calendar.error() && !calendar.data()}>
        <Notice error message={calendar.error()} retry={calendar.retry} />
      </If>
      <If when={calendar.data()}>
        <View
          class={announcement() ? 'hidden' : 'flex-1 min-h-0'}
          disabled={!!announcement()}
          accessibilityElementsHidden={!!announcement()}
        >
          <List
            ref={(ref) => {
              list = ref;
            }}
            testID='calendar-results'
            // Desktop lays the grid out at full length inside the page scroll, so the heading, the
            // date strip and the paging action travel with the cards. TV keeps the bounded lane
            // its remote walks.
            viewport='own'
            class='flex-1 min-h-0'
            onLayout={({ bounds }) => {
              if (bounds.size.width > 0) width.set(bounds.size.width);
              if (cardIntent) restoreCard();
            }}
            // A parent-viewport list is scrolled by the page around it and hears no scroll of its
            // own; the page's settled scroll calls `capturePosition` instead.
            onScroll={capturePosition}
            each={Array.from({ length: Math.ceil(items().length / columns()) }, (_, index) => ({
              id: calendarItemId(items()[index * columns()]),
              items: items().slice(index * columns(), (index + 1) * columns()),
            }))}
            keyExtractor={(row) => row.id}
            estimatedItemSize={posterCoverHeight(cardWidth()) + 84}
            contentStyle={{
              gap: space('xs'),
              paddingVertical: space('xxs'),
            }}
            footer={moreSlot()}
          >
            {(row) => (
              <View
                style={{ width: '100%', padding: space('xxs') }}
              >
                <CardControls
                  label={t('calendar.results.label')}
                  onNavigate={props.onNavigate}
                  class='w-full'
                  gap={space('md')}
                >
                  <Each of={Array.from({ length: columns() }, (_, index) => index)}>
                    {(slot) => (
                      <View class='flex-1'>
                        <If when={row().items[slot()]}>
                          {(item) => {
                            let ref: ViewRef | undefined;
                            effect(() => {
                              const id = calendarItemId(item());
                              if (ref) refs.set(id, ref);
                              if (cardIntent?.id === id) restoreCard();
                              cleanup(() => {
                                if (refs.get(id) === ref) refs.delete(id);
                              });
                            });
                            return (
                              <PosterCard
                                density='compact'
                                title={title(item())}
                                cover={cover(item())}
                                caption={caption(item())}
                                // One line on TV keeps a row's cards the same height: a second
                                // line on only some cards made the row taller than the list
                                // measured, and the paging control that follows the rows ended 18
                                // points past the lane's bottom edge — clipped, and out of reach of
                                // the remote. The caption itself is short enough for one line on TV
                                // because it no longer carries the pointer-only 查看安排 suffix.
                                captionLines={1}
                                testID={`calendar-${calendarItemId(item())}`}
                                selected={selectedId() === calendarItemId(item())}
                                // A page scroll never caps a cover; only the bounded TV lane does.
                                availableHeight={undefined}
                                width={cardRenderWidth()}
                                buttonRef={(node) => {
                                  ref = node;
                                  refs.set(calendarItemId(item()), node);
                                  if (cardIntent?.id === calendarItemId(item())) restoreCard();
                                }}
                                onFocus={() => {
                                  if (cardIntent?.id === calendarItemId(item())) {
                                    cardIntent = undefined;
                                  }
                                  props.onSource(source(calendarItemId(item())));
                                }}
                                onPress={() => {
                                  if (disposed || !props.active) return;
                                  props.onNavigate();
                                  const selected = {
                                    key: calendar.key(),
                                    id: calendarItemId(item()),
                                  };
                                  const restore = source(selected.id);
                                  props.onSource(restore);
                                  selectedItem.set(selected);
                                  const entry = item().entry;
                                  if (entry.kind === 'released') props.onOpen(entry.drama, restore);
                                  else {
                                    const owns = props.focusGuard();
                                    cancelAnimationFrame(announcementFrame);
                                    announcementFrame = requestAnimationFrame(() => {
                                      if (
                                        !disposed
                                        && props.active
                                        && owns()
                                        && selected.key === calendar.key()
                                        && selectedItem() === selected
                                        && announcement()
                                      ) {
                                        closeAnnouncement?.focus();
                                      }
                                    });
                                  }
                                }}
                              />
                            );
                          }}
                        </If>
                      </View>
                    )}
                  </Each>
                </CardControls>
              </View>
            )}
          </List>
        </View>
      </If>
    </>
  );
  return (
    <View testID='release-calendar' class='flex-1' style={{ gap: tvSpace('page') }}>{body()}</View>
  );
}
