import { signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import { CalendarDays, SlidersHorizontal } from 'nsh-icon-lucide';
import { Notice, ProviderFilter } from '../../../ui/src/index';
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
} from '../../../ui/src/mobile';
import { ReservationNotice } from '../ReservationAction';
import { calendarDateLabel, calendarItemId, calendarPublishLabel } from '../calendar';
import { sameReservationTarget } from '../pages/reservation-labels';
import { PageScroll } from './PageScroll';
import { MobilePageHeader } from './PageHeader';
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

export function Calendar(props: { store: Store }) {
  const calendar = props.store.calendar;
  const optionsOpen = signal(false);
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
  return (
    <PageScroll testID='release-calendar'>
      <MobilePageHeader
        store={props.store}
        title={t('mobile.calendar.title')}
        testID='calendar'
        action={
          <MobileIconButton
            icon={SlidersHorizontal}
            label={t('mobile.calendar.options')}
            variant='plain'
            size='md'
            testID='calendar-options'
            onPress={() => optionsOpen.set(true)}
          />
        }
      />
      <View style={{ gap: 4 }}>
        <MobileText role='page'>{t('mobile.calendar.title')}</MobileText>
        <MobileText role='meta' tone='muted'>{t('mobile.calendar.sub')}</MobileText>
      </View>
      <If when={providers().length > 1}>
        <ProviderFilter
          value={calendar.provider()}
          items={providers()}
          onChange={(value) => props.store.setPageProvider('calendar', value)}
          testID='calendar-provider'
          onSource={props.store.rememberSource}
          onNavigate={props.store.noteFocusIntent}
        />
      </If>
      <If when={calendar.mode() === 'calendar'}>
        <View class='flex-row' style={{ gap: 6 }}>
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
          title={t('mobile.calendar.empty')}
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
      <MobileText role='caption' tone='muted'>{t('mobile.calendar.footnote')}</MobileText>
      <MobileSheet
        open={optionsOpen()}
        onOpenChange={(open) => optionsOpen.set(open)}
        title={t('mobile.calendar.options')}
        closeLabel={t('ui.action.close')}
        testID='calendar-options-sheet'
        footer={
          <MobileButton
            variant='accent'
            label={t('mobile.common.done')}
            testID='calendar-options-done'
            onPress={() => optionsOpen.set(false)}
            class='w-full'
          />
        }
      >
        <View style={{ gap: 12 }}>
          <View style={{ gap: 8 }} testID='calendar-modes'>
            <MobileText role='caption' tone='muted' weight='semibold'>
              {t('calendar.mode.label')}
            </MobileText>
            <MobileChoiceChips
              accessibilityLabel={t('calendar.mode.label')}
              value={calendar.mode()}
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
              onChange={(value) => calendar.setMode(value === 'new' ? 'new' : 'calendar')}
              testID='calendar-mode-choices'
            />
          </View>
          <If when={calendar.mode() === 'new'}>
            <View style={{ gap: 8 }} testID='calendar-genders'>
              <MobileText role='caption' tone='muted' weight='semibold'>
                {t('calendar.gender.label')}
              </MobileText>
              <MobileChoiceChips
                accessibilityLabel={t('calendar.gender.label')}
                value={calendar.gender()}
                options={[
                  { value: '0', label: t('calendar.gender.all') },
                  { value: '1', label: t('calendar.gender.male') },
                  { value: '2', label: t('calendar.gender.female') },
                ]}
                onChange={(value) => calendar.setGender(value)}
                testID='calendar-gender-choices'
              />
            </View>
          </If>
        </View>
      </MobileSheet>
    </PageScroll>
  );
}
