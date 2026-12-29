import { effect, Text, View } from 'nsh';
import { t } from 'nsh/i18n';

import {
  MobileCardGroup,
  mobileCardStyle,
  mobileColor,
  MobileText,
  Notice,
} from '../../../ui/src/mobile';
import { PageScroll } from './PageScroll';
import { MobilePageHeader } from './PageHeader';
import type { Store } from '../store';

const dayKey = (value: Date) => {
  const year = String(value.getFullYear()).padStart(4, '0');
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const localToday = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};

const minutesLabel = (ms: number) => {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return t('history.stats.duration.minutes', { minutes });
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest
    ? t('history.stats.duration.hoursMinutes', { hours, rest })
    : t('history.stats.duration.hours', { hours });
};

export function Stats(props: { store: Store }) {
  const state = props.store.watchStatistics;
  effect(() => {
    void state.ensure();
  });
  const waiting = () => state.loading() && !state.snapshot();
  const dayMap = () => {
    const map = new Map<string, number>();
    for (const day of state.snapshot()?.days ?? []) map.set(day.day, day.duration_ms);
    return map;
  };
  const today = localToday();
  const todayMs = () => dayMap().get(dayKey(today)) ?? 0;
  const weekBars = () => {
    const values = dayMap();
    const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index);
      return {
        day: dayKey(date),
        ms: values.get(dayKey(date)) ?? 0,
        label: t(
          ([
            'mobile.stats.weekday.mon',
            'mobile.stats.weekday.tue',
            'mobile.stats.weekday.wed',
            'mobile.stats.weekday.thu',
            'mobile.stats.weekday.fri',
            'mobile.stats.weekday.sat',
            'mobile.stats.weekday.sun',
          ] as const)[index],
        ),
      };
    });
  };
  const weekTotal = () => weekBars().reduce((sum, bar) => sum + bar.ms, 0);
  const previousWeekTotal = () => {
    const values = dayMap();
    const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    let sum = 0;
    for (let index = 7; index < 14; index++) {
      const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - index);
      sum += values.get(dayKey(date)) ?? 0;
    }
    return sum;
  };
  const weekDelta = () => {
    if (weekTotal() === 0 && previousWeekTotal() === 0) {
      return t('mobile.stats.weekNoRecord');
    }
    const diff = weekTotal() - previousWeekTotal();
    if (Math.abs(diff) < 60_000) return t('mobile.stats.weekSame');
    const minutes = Math.round(Math.abs(diff) / 60_000);
    return diff > 0
      ? t('mobile.stats.weekMore', { minutes })
      : t('mobile.stats.weekLess', { minutes });
  };
  const maxWeek = () => Math.max(1, ...weekBars().map((bar) => bar.ms));
  const streak = () => {
    const values = dayMap();
    if (!values.size) return 0;
    const cursor = new Date(today);
    if (!values.get(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    let count = 0;
    while ((values.get(dayKey(cursor)) ?? 0) > 0) {
      count++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return count;
  };
  const totalHours = () => {
    const ms = [...dayMap().values()].reduce((sum, value) => sum + value, 0);
    return String(Math.round(ms / 3_600_000));
  };
  const heat = () => {
    const values = dayMap();
    const max = Math.max(1, ...values.values());
    return Array.from({ length: 112 }, (_, index) => {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (111 - index));
      const ms = values.get(dayKey(date)) ?? 0;
      const level = ms <= 0 ? 0 : Math.min(4, Math.max(1, Math.ceil((ms / max) * 4)));
      return { day: dayKey(date), ms, level };
    });
  };
  const heatColumns = () => {
    const cells = heat();
    return Array.from({ length: 16 }, (_, column) => cells.slice(column * 7, column * 7 + 7));
  };
  const heatSummary = () => {
    const active = heat().filter((cell) => cell.ms > 0);
    if (!active.length) return t('mobile.stats.heatEmpty');
    const longest = Math.max(...active.map((cell) => cell.ms));
    return t('mobile.stats.heatSummary', {
      days: active.length,
      duration: minutesLabel(longest),
    });
  };
  const heatColor = (level: number) =>
    level === 0
      ? mobileColor('surface-strong')
      : level === 1
      ? mobileColor('mobile-accent-soft-2')
      : level === 2
      ? 'rgba(225,29,72,0.42)'
      : level === 3
      ? 'rgba(225,29,72,0.68)'
      : mobileColor('primary');
  return (
    <PageScroll testID='stats-scroll'>
      <MobilePageHeader store={props.store} title={t('mobile.stats.title')} testID='stats' />
      <If when={!!state.error()}>
        <Notice error message={state.error()} retry={() => void state.refetch()} />
      </If>
      <If when={waiting()}>
        <View
          testID='stats-loading'
          style={[mobileCardStyle({ radius: 22 }), { padding: 18, alignItems: 'center' }]}
        >
          <MobileText role='body' tone='muted'>{t('history.stats.loading')}</MobileText>
        </View>
      </If>
      <If when={!waiting()}>
        <View style={{ gap: 16 }}>
          <View
            testID='stats-hero'
            style={[mobileCardStyle({ radius: 22 }), { padding: 18, gap: 12 }]}
          >
            <MobileText role='caption' tone='muted'>{t('mobile.stats.week')}</MobileText>
            <View class='flex-row flex-wrap items-baseline' style={{ gap: 10 }}>
              <MobileText role='display'>{minutesLabel(weekTotal())}</MobileText>
              <If when={!!state.snapshot()}>
                <MobileText role='meta' tone='muted'>{weekDelta()}</MobileText>
              </If>
            </View>
            <View class='flex-row items-end justify-between' style={{ height: 92 }}>
              <Each of={weekBars()} key={(bar) => bar.day}>
                {(bar) => {
                  const height = Math.max(4, Math.round((bar().ms / maxWeek()) * 66));
                  const isToday = () => bar().day === dayKey(today);
                  return (
                    <View class='items-center' style={{ gap: 5, flex: 1 }}>
                      <View
                        role='image'
                        accessibilityLabel={t('mobile.stats.barLabel', {
                          day: bar().label,
                          duration: minutesLabel(bar().ms),
                        })}
                        style={{
                          width: 14,
                          height,
                          borderRadius: 6,
                          backgroundColor: isToday()
                            ? mobileColor('primary')
                            : mobileColor('mobile-accent-soft-2'),
                        }}
                      />
                      <View accessibilityElementsHidden>
                        <MobileText role='caption' tone='muted'>{bar().label}</MobileText>
                      </View>
                    </View>
                  );
                }}
              </Each>
            </View>
          </View>
          <View class='flex-row' style={{ gap: 10 }}>
            <View
              testID='stats-today'
              style={[
                mobileCardStyle({ radius: 16 }),
                { flex: 1, padding: 12, gap: 2, alignItems: 'center' },
              ]}
            >
              <Text
                style={{
                  fontSize: 20,
                  lineHeight: 24,
                  fontWeight: 700,
                  color: mobileColor('foreground'),
                  textAlign: 'center',
                }}
              >
                {String(Math.round(todayMs() / 60_000))}
              </Text>
              <MobileText role='caption' tone='muted' align='center'>
                {t('mobile.stats.todayMinutes')}
              </MobileText>
            </View>
            <View
              testID='stats-streak'
              style={[
                mobileCardStyle({ radius: 16 }),
                { flex: 1, padding: 12, gap: 2, alignItems: 'center' },
              ]}
            >
              <Text
                style={{
                  fontSize: 20,
                  lineHeight: 24,
                  fontWeight: 700,
                  color: mobileColor('foreground'),
                  textAlign: 'center',
                }}
              >
                {t('mobile.stats.daysValue', { days: streak() })}
              </Text>
              <MobileText role='caption' tone='muted' align='center'>
                {t('mobile.stats.streak')}
              </MobileText>
            </View>
            <View
              testID='stats-total'
              style={[
                mobileCardStyle({ radius: 16 }),
                { flex: 1, padding: 12, gap: 2, alignItems: 'center' },
              ]}
            >
              <Text
                style={{
                  fontSize: 20,
                  lineHeight: 24,
                  fontWeight: 700,
                  color: mobileColor('foreground'),
                  textAlign: 'center',
                }}
              >
                {totalHours()}
              </Text>
              <MobileText role='caption' tone='muted' align='center'>
                {t('mobile.stats.totalHours')}
              </MobileText>
            </View>
          </View>
          <MobileCardGroup testID='stats-heat-card' style={{ padding: 16, gap: 12 }}>
            <MobileText role='section'>{t('mobile.stats.heat')}</MobileText>
            <View
              role='image'
              accessibilityLabel={heatSummary()}
              class='flex-row'
              style={{ gap: 3 }}
            >
              <View accessibilityElementsHidden class='flex-row' style={{ gap: 3 }}>
                <Each of={heatColumns()} key={(column) => column[0]?.day ?? ''}>
                  {(column) => (
                    <View style={{ gap: 3 }}>
                      <Each of={column()} key={(cell) => cell.day}>
                        {(cell) => (
                          <View
                            style={{
                              width: 11,
                              height: 11,
                              borderRadius: 3,
                              backgroundColor: heatColor(cell().level),
                            }}
                          />
                        )}
                      </Each>
                    </View>
                  )}
                </Each>
              </View>
            </View>
            <View class='flex-row items-center justify-end' style={{ gap: 4 }}>
              <MobileText role='caption' tone='muted'>{t('mobile.stats.less')}</MobileText>
              <Each of={[0, 1, 2, 3, 4]} key={(level) => level}>
                {(level) => (
                  <View
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 3,
                      backgroundColor: heatColor(level()),
                    }}
                  />
                )}
              </Each>
              <MobileText role='caption' tone='muted'>{t('mobile.stats.more')}</MobileText>
            </View>
          </MobileCardGroup>
        </View>
      </If>
    </PageScroll>
  );
}
