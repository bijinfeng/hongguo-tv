import { cleanup, signal, View, windowSize } from 'nsh';
import { t } from 'nsh/i18n';
import { CalendarDays, SlidersHorizontal } from 'nsh-icon-lucide';

import {
  MOBILE_RADIUS,
  MobileButton,
  MobileCardGroup,
  mobileCardStyle,
  MobileChoiceChips,
  mobileColor,
  MobileCoverRow,
  MobileEmpty,
  MobileIconButton,
  MobileSheet,
  MobileText,
  MobileTextButton,
  Notice,
} from '../../../ui/src/mobile';
import { ReservationNotice } from './ReservationAction';
import { calendarDateLabel, calendarItemId, calendarPublishLabel } from '../calendar';
import { sameReservationTarget } from '../pages/reservation-labels';
import { MobileProviderFilter } from './ProviderFilter';
import { PageScroll } from './PageScroll';
import { MobilePageHeader } from './PageHeader';
import { MobileFilterToast } from './FilterToast';
import type { CalendarMode } from '../calendar';
import type { CalendarItem, ReservationTarget } from '../../../core-client/src/index';
import type { Store } from '../store';

const WEEKDAY_KEYS = [
  'mobile.stats.weekday.sun',
  'mobile.stats.weekday.mon',
  'mobile.stats.weekday.tue',
  'mobile.stats.weekday.wed',
  'mobile.stats.weekday.thu',
  'mobile.stats.weekday.fri',
  'mobile.stats.weekday.sat',
] as const;
const weekdayLabel = (value: string) => {
  const date = new Date(Date.UTC(
    Number(value.slice(0, 4)),
    Number(value.slice(4, 6)) - 1,
    Number(value.slice(6)),
  ));
  return t(WEEKDAY_KEYS[date.getUTCDay()]);
};
const DEFAULT_GENDER = '2';
const genderLabel = (value: string) =>
  value === '0'
    ? t('calendar.gender.all')
    : value === '1'
    ? t('calendar.gender.male')
    : t('calendar.gender.female');

export function Calendar(props: { store: Store }) {
  const calendar = props.store.calendar;
  const optionsOpen = signal(false);
  const draftMode = signal<CalendarMode>('calendar');
  const draftGender = signal(DEFAULT_GENDER);
  const toast = signal('');
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => {
    if (toastTimer !== undefined) clearTimeout(toastTimer);
  });
  const signedIn = () => props.store.account()?.logged_in === true;
  const items = () => calendar.data()?.items ?? [];
  const dates = () => calendar.schema()?.dates ?? [];
  const visibleDates = () => {
    const all = dates();
    if (all.length <= 7) return all;
    const index = Math.max(0, all.indexOf(calendar.effectiveDate()));
    const start = Math.max(0, Math.min(index - 3, all.length - 7));
    return all.slice(start, start + 7);
  };
  const providers = () => props.store.pageProviderOptions('calendar');
  const targetOf = (item: CalendarItem): ReservationTarget | undefined =>
    item.reservation_id ? { kind: 'item', id: item.reservation_id } : undefined;
  const reserved = (item: CalendarItem) => {
    const target = targetOf(item);
    return target ? props.store.reservations.membership(target) === true : false;
  };
  const pending = (item: CalendarItem) => {
    const target = targetOf(item);
    return !!target
      && sameReservationTarget(props.store.reservations.mutation()?.target, target)
      && props.store.reservations.mutation()?.state === 'pending';
  };
  const blocked = () =>
    !props.store.reservations.snapshot()
    || props.store.reservations.loading()
    || props.store.reservations.stale()
    || props.store.reservations.busy();
  const reserve = (item: CalendarItem) => {
    const target = targetOf(item);
    if (!target) return;
    props.store.noteFocusIntent();
    if (!signedIn()) {
      props.store.accountPage(() => {});
      props.store.restoreFocus();
      return;
    }
    if (blocked()) return;
    void props.store.reservations.set(target, !reserved(item)).catch(() => {});
  };
  const titleOf = (item: CalendarItem) =>
    item.entry.kind === 'released'
      ? item.entry.drama.title
      : item.entry.title;
  const metaOf = (item: CalendarItem) =>
    [calendarPublishLabel(item), ...(item.tags ?? []).slice(0, 1)].filter(Boolean).join(' · ');
  const coverOf = (item: CalendarItem) =>
    item.entry.kind === 'released'
      ? item.entry.drama.cover_fallback || item.entry.drama.cover
      : item.entry.cover_fallback || item.entry.cover;
  const infoFor = (mode: CalendarMode, gender: string) => {
    const labels: string[] = [];
    if (mode === 'new') labels.push(t('nav.newReleases'));
    if (gender !== DEFAULT_GENDER) labels.push(genderLabel(gender));
    return { count: labels.length, summary: labels.join(' · ') };
  };
  const appliedInfo = () => infoFor(calendar.mode(), calendar.gender());
  const draftInfo = () => infoFor(draftMode(), draftGender());
  const activeSummary = () => {
    const info = appliedInfo();
    return info.count
      ? t('mobile.filter.selectedSummary', { count: info.count, summary: info.summary })
      : undefined;
  };
  const openOptions = () => {
    draftMode.set(calendar.mode());
    draftGender.set(calendar.gender());
    optionsOpen.set(true);
  };
  const clearOptions = () => {
    calendar.configure('calendar', DEFAULT_GENDER);
    optionsOpen.set(false);
  };
  const applyDraft = () => {
    const current = draftInfo();
    calendar.configure(draftMode(), draftGender());
    optionsOpen.set(false);
    toast.set(
      current.count
        ? t('mobile.filter.appliedSummary', { summary: current.summary })
        : t('mobile.filter.applied'),
    );
    if (toastTimer !== undefined) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastTimer = undefined;
      toast.set('');
    }, 1800);
  };
  const dateGap = () => windowSize().width < 380 ? 2 : 6;
  return (
    <View class='flex-1 min-h-0'>
      <PageScroll testID='release-calendar'>
        <MobilePageHeader
          store={props.store}
          title={calendar.mode() === 'new' ? t('nav.newReleases') : t('mobile.calendar.title')}
          testID='calendar'
          action={
            <MobileIconButton
              icon={SlidersHorizontal}
              label={t('mobile.calendar.options')}
              variant='plain'
              size='md'
              badge={appliedInfo().count}
              testID='calendar-options'
              onPress={openOptions}
            />
          }
        />
        <If when={providers().length > 1}>
          <MobileProviderFilter
            value={calendar.provider()}
            items={providers()}
            onChange={(value) => {
              props.store.noteFocusIntent();
              props.store.setPageProvider('calendar', value);
            }}
            testID='calendar-provider'
          />
        </If>
        <If when={calendar.mode() === 'calendar'}>
          <View class='flex-row' style={{ gap: dateGap() }}>
            <Each of={visibleDates()} key={(date) => date}>
              {(date) => {
                const selected = () => date() === calendar.effectiveDate();
                return (
                  <View
                    testID={`calendar-date-${date()}`}
                    role='button'
                    accessibilityLabel={calendarDateLabel(date())}
                    accessibilityState={{ selected: selected() }}
                    onPress={() => {
                      props.store.noteFocusIntent();
                      calendar.setDate(date());
                    }}
                    class='flex-1 items-center justify-center'
                    style={{
                      paddingTop: 8,
                      paddingBottom: 7,
                      gap: 2,
                      borderRadius: 15,
                      borderWidth: selected() ? 0 : 1,
                      borderColor: mobileColor('border'),
                      backgroundColor: selected() ? mobileColor('primary') : mobileColor('card'),
                    }}
                  >
                    <MobileText
                      role='caption'
                      tone={selected() ? 'onAccent' : 'muted'}
                      weight={selected() ? 'semibold' : 'regular'}
                    >
                      {weekdayLabel(date())}
                    </MobileText>
                    <MobileText
                      role='title'
                      tone={selected() ? 'onAccent' : 'ink'}
                      weight='bold'
                    >
                      {String(Number(date().slice(6)))}
                    </MobileText>
                  </View>
                );
              }}
            </Each>
          </View>
        </If>
        <If when={appliedInfo().count > 0}>
          <View
            testID='calendar-filter-summary'
            class='flex-row items-center'
            style={[
              mobileCardStyle({ radius: 12 }),
              { paddingLeft: 12, paddingRight: 4, paddingVertical: 2, gap: 6 },
            ]}
          >
            <MobileText role='caption' tone='muted' lines={1} class='flex-1 min-w-0'>
              {activeSummary() ?? ''}
            </MobileText>
            <MobileTextButton
              label={t('mobile.filter.clear')}
              testID='calendar-filter-clear'
              onPress={clearOptions}
            />
          </View>
        </If>
        <If when={calendar.loading() && !calendar.data()}>
          <View
            testID='calendar-pending'
            style={[
              mobileCardStyle({ radius: MOBILE_RADIUS.cardLarge }),
              { padding: 24, alignItems: 'center' },
            ]}
          >
            <MobileText role='body' tone='muted'>{t('calendar.loading')}</MobileText>
          </View>
        </If>
        <If when={!!calendar.error()}>
          <Notice
            error
            message={calendar.error()}
            retry={() => calendar.retry()}
            testID='calendar-error'
          />
        </If>
        <If when={calendar.data() && items().length === 0}>
          <MobileEmpty
            icon={CalendarDays}
            title={calendar.mode() === 'new'
              ? t('calendar.empty.new')
              : t('calendar.empty.day')}
            testID='calendar-empty'
          />
        </If>
        <If when={items().length > 0}>
          <MobileCardGroup testID='calendar-results'>
            <Each of={items()} key={calendarItemId}>
              {(item) => (
                <MobileCoverRow
                  divided={items().indexOf(item()) > 0}
                  testID={`calendar-${calendarItemId(item())}`}
                  title={titleOf(item())}
                  meta={metaOf(item())}
                  cover={coverOf(item())}
                  onPress={() => {
                    const entry = item().entry;
                    if (entry.kind === 'released') props.store.open(entry.drama);
                  }}
                  trailing={item().entry.kind === 'upcoming'
                    ? (
                      <View class='flex-row items-center'>
                        <MobileButton
                          variant={reserved(item()) ? 'soft' : 'outline'}
                          size='sm'
                          testID='calendar-reservation'
                          label={reserved(item())
                            ? t('mobile.calendar.reserved')
                            : t('mobile.calendar.reserve')}
                          loading={pending(item())}
                          disabled={!targetOf(item())
                            || (signedIn() && blocked())}
                          onPress={() => reserve(item())}
                        />
                      </View>
                    )
                    : undefined}
                />
              )}
            </Each>
          </MobileCardGroup>
        </If>
        <ReservationNotice
          store={props.store}
          active={props.store.activePage('calendar')}
          testID='calendar-reservation-state'
          showInitialLoading={false}
        />
        <If when={calendar.data()?.has_more}>
          <MobileButton
            variant='outline'
            label={t('browse.loadMore.more')}
            loading={calendar.loading()}
            testID='calendar-more'
            onPress={() => void calendar.loadMore()}
          />
        </If>
        <MobileSheet
          open={optionsOpen()}
          onOpenChange={(open) => optionsOpen.set(open)}
          title={t('mobile.calendar.options')}
          subtitle={t('mobile.calendar.title')}
          closeLabel={t('ui.action.close')}
          testID='calendar-options-sheet'
          footer={
            <View class='flex-row' style={{ gap: 10 }}>
              <View style={{ width: 112 }}>
                <MobileButton
                  variant='cream'
                  size='lg'
                  label={t('mobile.filter.reset')}
                  disabled={draftInfo().count === 0}
                  testID='calendar-options-reset'
                  onPress={() => {
                    draftMode.set('calendar');
                    draftGender.set(DEFAULT_GENDER);
                  }}
                  class='w-full'
                />
              </View>
              <View class='flex-1 min-w-0'>
                <MobileButton
                  variant='accent'
                  size='lg'
                  label={draftInfo().count
                    ? t('mobile.filter.viewResultsCount', { count: draftInfo().count })
                    : t('mobile.filter.viewResults')}
                  testID='calendar-options-done'
                  onPress={applyDraft}
                  class='w-full'
                />
              </View>
            </View>
          }
        >
          <View style={{ gap: 12 }}>
            <View style={{ gap: 8 }} testID='calendar-modes'>
              <MobileText role='caption' tone='muted' weight='semibold'>
                {t('calendar.mode.label')}
              </MobileText>
              <MobileChoiceChips
                accessibilityLabel={t('calendar.mode.label')}
                value={draftMode()}
                options={[
                  {
                    value: 'calendar',
                    label: t('nav.calendar'),
                    testID: 'calendar-mode-calendar',
                  },
                  {
                    value: 'new',
                    label: t('nav.newReleases'),
                    testID: 'calendar-mode-new',
                  },
                ]}
                onChange={(value) => {
                  draftMode.set(value === 'new' ? 'new' : 'calendar');
                }}
                testID='calendar-mode-choices'
              />
            </View>
            <View style={{ gap: 8 }} testID='calendar-genders'>
              <MobileText role='caption' tone='muted' weight='semibold'>
                {t('calendar.gender.label')}
              </MobileText>
              <MobileChoiceChips
                accessibilityLabel={t('calendar.gender.label')}
                value={draftGender()}
                options={[
                  { value: '0', label: t('calendar.gender.all'), testID: 'calendar-gender-all' },
                  { value: '1', label: t('calendar.gender.male'), testID: 'calendar-gender-male' },
                  {
                    value: '2',
                    label: t('calendar.gender.female'),
                    testID: 'calendar-gender-female',
                  },
                ]}
                onChange={(value) => draftGender.set(value)}
                testID='calendar-gender-choices'
              />
            </View>
          </View>
        </MobileSheet>
      </PageScroll>
      <If when={!!toast()}>
        <MobileFilterToast testID='calendar-filter-applied' message={toast()} />
      </If>
    </View>
  );
}
