import { cleanup, signal, Text, View } from 'nsh';
import { Button } from 'nsh-ui';
import { calendarItemId, createCalendar, validCalendarDate } from '../src/calendar';
import { type BrowseCursor, createBrowseCursor } from '../src/browse-pagination';

import type { CalendarItem, CalendarResult, NewSeriesResult } from '../../core-client/src/index';

const released = (id: string): CalendarItem => ({
  entry: { kind: 'released', drama: { series_id: id, title: `短剧${id}`, cover: '', intro: '' } },
  tags: [],
});
const upcoming = (id: string): CalendarItem => ({
  entry: { kind: 'upcoming', title: `预告${id}`, cover: '', intro: '未上线公告' },
  reservation_id: id,
  tags: [],
});
const schema = {
  dates: ['20261114', '20261115'],
  default_date: '20261114',
  current_date: '20261114',
};

/** Deferred fake deliberately ignores abort, proving controller ownership beyond transport cooperation. */
export function CalendarStateFixture() {
  const active = signal(false);
  const shown = signal(true);
  const events = signal<string[]>([]);
  const log = (value: string) => events.update((all) => [...all, value]);
  const pending = new Map<
    number,
    { path: string; resolve: (value: unknown) => void; reject: () => void }
  >();
  let number = 0;
  let calendar: ReturnType<typeof createCalendar> | undefined;
  let paging: BrowseCursor | undefined;
  function Owner() {
    const owned = createCalendar(async <T,>(path: string, abort?: AbortSignal, body?: unknown) => {
      if (body !== undefined) throw new Error('Calendar cannot write');
      const id = ++number;
      log(`read${id}:${path}`);
      abort?.addEventListener('abort', () => log(`abort${id}`));
      return new Promise<unknown>((resolve, reject) =>
        pending.set(id, { path, resolve, reject: () => reject(new Error('合成失败')) })
      ) as Promise<T>;
    }, active);
    const cursor = createBrowseCursor({
      data: owned.data,
      key: owned.key,
      stale: () => false,
      loading: owned.loading,
      error: owned.error,
      loadMore: owned.loadMore,
      retry: owned.retry,
    }, active);
    calendar = owned;
    paging = cursor;
    cleanup(() => {
      calendar = undefined;
      paging = undefined;
    });
    return (
      <View testID='calendar-owner'>
        <Text>{`ids:${owned.data()?.items.map(calendarItemId).join(',') ?? 'none'}`}</Text>
        <Text>{`selection:${owned.key()}`}</Text>
        <Text>{`dates:${owned.schema()?.dates.join(',') ?? ''}`}</Text>
        <Text>{`effective:${owned.effectiveDate()}`}</Text>
        <Text>{`loading:${owned.loading()}`}</Text>
        <Text>{`calendar-paging-busy:${cursor.busy()}`}</Text>
        <Text>{`calendar-shared-selection:${'selected' in owned}`}</Text>
        <Text>{owned.error() ? 'calendar-error' : 'no-error'}</Text>
        <Text>
          {`cursor:${owned.data()?.next_offset ?? '-'}:${
            owned.data()?.next_subscribe_offset ?? '-'
          }`}
        </Text>
      </View>
    );
  }
  const complete = (
    id: number,
    type:
      | 'first'
      | 'transition'
      | 'empty'
      | 'stalled'
      | 'terminal'
      | 'bad-schema'
      | 'no-schema'
      | 'midnight' = 'first',
  ) => {
    const read = pending.get(id);
    if (!read) return;
    const result: CalendarResult = {
      items: type === 'empty'
        ? []
        : type === 'transition'
        ? [upcoming('1'), upcoming('3')]
        : [released('1'), released('2'), released('2'), upcoming('1')],
      has_more: type !== 'terminal',
      next_offset: type === 'stalled'
        ? 0
        : type === 'transition'
        ? 24
        : type === 'empty' || type === 'midnight'
        ? 60
        : 45,
      ...(type === 'transition' ? { next_subscribe_offset: 23 } : {}),
      session_id: 'fixture-session',
      calendar: type === 'no-schema'
        ? undefined
        : type === 'bad-schema'
        ? { ...schema, dates: ['20260229'] }
        : type === 'midnight'
        ? { ...schema, current_date: '20261115', default_date: '20261115' }
        : schema,
    };
    const isNew = read.path.includes('/new?');
    const next: CalendarResult | NewSeriesResult = isNew
      ? {
        items: [released('10'), released('10')].map((item) =>
          item.entry.kind === 'released' ? item.entry.drama : neverDrama()
        ),
        has_more: true,
        next_offset: 20,
        session_id: 'new-session',
      }
      : result;
    read.resolve(next);
    pending.delete(id);
  };
  return (
    <View class='flex-1 bg-background'>
      <View class='flex-row flex-wrap'>
        <Button variant='outline' onPress={() => active.set(true)} accessibilityLabel='激活日历'>
          {'激活日历'}
        </Button>
        <Button variant='outline' onPress={() => active.set(false)} accessibilityLabel='隐藏日历'>
          {'隐藏日历'}
        </Button>
        <Button
          variant='outline'
          onPress={() => calendar?.setMode('calendar')}
          accessibilityLabel='日历模式'
        >
          {'日历模式'}
        </Button>
        <Button
          variant='outline'
          onPress={() => calendar?.setMode('new')}
          accessibilityLabel='新剧模式'
        >
          {'新剧模式'}
        </Button>
        <Button
          variant='outline'
          onPress={() => calendar?.setDate('20261115')}
          accessibilityLabel='选择明天'
        >
          {'选择明天'}
        </Button>
        <Button
          variant='outline'
          onPress={() => calendar?.setDate('20261114')}
          accessibilityLabel='选择今天'
        >
          {'选择今天'}
        </Button>
        <Button
          variant='outline'
          onPress={() => calendar?.setDate('20261116')}
          accessibilityLabel='拒绝虚构日期'
        >
          {'拒绝虚构日期'}
        </Button>
        <Button
          variant='outline'
          onPress={() => calendar?.setGender('1')}
          accessibilityLabel='选择男生'
        >
          {'选择男生'}
        </Button>
        <Button variant='outline' onPress={() => complete(1)} accessibilityLabel='完成首屏'>
          {'完成首屏'}
        </Button>
        <Button variant='outline' onPress={() => complete(number)} accessibilityLabel='完成当前'>
          {'完成当前'}
        </Button>
        <Button variant='outline' onPress={() => complete(2)} accessibilityLabel='完成旧续页'>
          {'完成旧续页'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(number, 'transition')}
          accessibilityLabel='完成阶段切换'
        >
          {'完成阶段切换'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(number, 'empty')}
          accessibilityLabel='完成空页'
        >
          {'完成空页'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(number, 'midnight')}
          accessibilityLabel='完成跨日页'
        >
          {'完成跨日页'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(number, 'stalled')}
          accessibilityLabel='完成坏游标'
        >
          {'完成坏游标'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(number, 'bad-schema')}
          accessibilityLabel='完成坏日期'
        >
          {'完成坏日期'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(number, 'no-schema')}
          accessibilityLabel='完成无日期'
        >
          {'完成无日期'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(number, 'terminal')}
          accessibilityLabel='完成末页'
        >
          {'完成末页'}
        </Button>
        <Button
          variant='outline'
          onPress={() => pending.get(number)?.reject()}
          accessibilityLabel='失败当前'
        >
          {'失败当前'}
        </Button>
        <Button
          variant='outline'
          onPress={() => {
            calendar?.loadMore();
            calendar?.loadMore();
          }}
          accessibilityLabel='追加日历'
        >
          {'追加日历'}
        </Button>
        <Button variant='outline' onPress={() => calendar?.retry()} accessibilityLabel='重试日历'>
          {'重试日历'}
        </Button>
        <Button
          variant='outline'
          onPress={() => paging?.append()}
          accessibilityLabel='追加日历游标'
        >
          {'追加日历游标'}
        </Button>
        <Button variant='outline' onPress={() => paging?.retry()} accessibilityLabel='重试日历游标'>
          {'重试日历游标'}
        </Button>
        <Button variant='outline' onPress={() => shown.set(false)} accessibilityLabel='移除日历'>
          {'移除日历'}
        </Button>
        <Button
          variant='outline'
          onPress={() =>
            log(
              validCalendarDate('20240229')
                && !validCalendarDate('19000229')
                && !validCalendarDate('20260431')
                ? 'dates-valid'
                : 'dates-invalid',
            )}
          accessibilityLabel='验证真实日期'
        >
          {'验证真实日期'}
        </Button>
      </View>
      <Text class='line-clamp-4'>{events().join('|')}</Text>
      <If when={shown()}>
        <Owner />
      </If>
    </View>
  );
}
function neverDrama(): never {
  throw new Error('Only released fixture rows are dramas');
}
