import { cleanup, signal, Text, View } from 'nsh';
import { Button } from 'nsh-longbridge';
import { createSeasons } from '../src/seasons';

import type { Drama, SeriesSeason } from '../../core-client/src/index';

const episodes = (id: string) => [
  { index: 1, video_id: `${id}1`, locked: false },
  { index: 2, video_id: `${id}2`, locked: false },
];
const drama = (id: string): Drama => ({
  series_id: id,
  title: `作品${id}`,
  cover: '',
  intro: '',
  episode_count: 2,
});
const season = (
  id: string,
  index: number | undefined,
  upcoming = false,
  playable = !upcoming,
): SeriesSeason => ({
  drama: drama(id),
  season_index: index,
  label: `第${index}季`,
  upcoming,
  playable,
  ...(playable ? { first_video_id: `${id}1` } : {}),
  ...(upcoming ? { reservation_id: id } : {}),
});
const list = (mode = 'valid') => ({
  items: [
    season('200', 2),
    season('100', mode === 'valid' ? undefined : 1),
    season('300', 3, true),
    season('400', 4, false, false),
  ]
    .filter((row) => mode !== 'gap' || row.drama.series_id !== '200')
    .filter((row) => mode !== 'last' || row.drama.series_id === '100')
    .map((row) =>
      row.drama.series_id === '200' && ['upcoming', 'unavailable'].includes(mode)
        ? season('200', 2, mode === 'upcoming', false)
        : row
    )
    .concat(
      mode === 'duplicate-next'
        ? [season('250', 2)]
        : mode === 'duplicate-current'
        ? [season('150', 1)]
        : [],
    ),
});

/** Read-only deferred transport deliberately ignores abort to expose stale-write bugs. */
export function SeasonsStateFixture() {
  const active = signal(false);
  const mounted = signal(true);
  const source = signal<Drama | undefined>(drama('100'));
  const events = signal<string[]>([]);
  const log = (event: string) => events.update((all) => [...all, event]);
  const pending = new Map<
    number,
    { path: string; resolve: (value: unknown) => void; reject: (error?: Error) => void }
  >();
  let count = 0;
  let context: ReturnType<typeof createSeasons> | undefined;
  function Owner() {
    const owned = createSeasons(
      async <T,>(path: string, abort?: AbortSignal, body?: unknown) => {
        if (
          body !== undefined || !/^\/api\/v1\/series\/(seasons|next-season|detail)\?/.test(path)
        ) {
          throw new Error('Unexpected side-effect request');
        }
        const id = ++count;
        log(`read${id}:${path}`);
        abort?.addEventListener('abort', () => log(`abort${id}`));
        return new Promise<unknown>((resolve, reject) =>
          pending.set(id, {
            path,
            resolve,
            reject: (error = new Error('合成失败')) => reject(error),
          })
        ) as Promise<T>;
      },
      source,
      active,
    );
    context = owned;
    cleanup(() => {
      context = undefined;
    });
    return (
      <View testID='seasons-owner' class='flex-row flex-wrap' style={{ gap: 12 }}>
        <Text>{`source:${owned.source()?.series_id ?? 'none'}`}</Text>
        <Text>{`source-type:${owned.source()?.content_type ?? 'none'}`}</Text>
        <Text>{`selected:${owned.selectedId()}`}</Text>
        <Text>{`drama:${owned.selectedDrama()?.series_id ?? 'none'}`}</Text>
        <Text>{`drama-type:${owned.selectedDrama()?.content_type ?? 'none'}`}</Text>
        <Text>{`availability:${owned.availability()}`}</Text>
        <Text>
          {`ids:${
            owned
              .items()
              .map((row) => row.drama.series_id)
              .join(',')
          }`}
        </Text>
        <Text>{`loading:${owned.loading()}`}</Text>
        <Text>{owned.error() ? 'seasons-error' : 'seasons-ok'}</Text>
        <Text>{`seasons-message:${owned.error()}`}</Text>
        <Text>{`next-loading:${owned.nextLoading()}`}</Text>
        <Text>{owned.nextError() ? 'next-error' : 'next-ok'}</Text>
        <Text>{`next-message:${owned.nextError()}`}</Text>
        <Text>{`next-status:${owned.nextStatus()}`}</Text>
        <Text>
          {`next:${owned.nextResult()?.drama.series_id ?? 'none'}:${
            owned.nextResult()?.episode.video_id ?? 'none'
          }`}
        </Text>
      </View>
    );
  }
  const complete = (id: number, mode = 'valid') => {
    const task = pending.get(id);
    if (!task) return;
    const path = new URL(task.path, 'http://127.0.0.1').pathname;
    if (path.endsWith('/seasons')) {
      task.resolve(mode === 'invalid' ? { items: [season('300', 3, true, true)] } : list(mode));
    } else if (path.endsWith('/next-season')) {
      task.resolve({
        current_season: mode === 'zero' ? 0 : 1,
        next: mode === 'none' || mode === 'zero'
          ? null
          : mode === 'upcoming'
          ? season('300', 3, true)
          : season('200', 2),
      });
    } else {
      task.resolve({
        ...drama(mode === 'identity' ? '900' : '200'),
        ...(mode === 'type' ? { content_type: 'wrong' } : {}),
        episodes: mode === 'video'
          ? episodes('900')
          : episodes('200').map((item) => ({
            ...item,
            locked: mode === 'locked' || item.locked,
          })),
      });
    }
    pending.delete(id);
  };
  const resolveNext = () => {
    const current = { ...drama('100'), episodes: episodes('100') };
    void context
      ?.next(current, current.episodes[1])
      .then((result) => log(`returned:${result?.drama.series_id ?? 'none'}`));
  };
  return (
    <View class='flex-1 bg-background'>
      <View class='flex-row flex-wrap'>
        <Button variant='outline' onPress={() => active.set(true)} accessibilityLabel='激活系列'>
          {'激活系列'}
        </Button>
        <Button variant='outline' onPress={() => active.set(false)} accessibilityLabel='隐藏系列'>
          {'隐藏系列'}
        </Button>
        <Button
          variant='outline'
          onPress={() => source.set({ ...drama('100'), content_type: 'drama' })}
          accessibilityLabel='切换来源类型'
        >
          {'切换来源类型'}
        </Button>
        <Button
          variant='outline'
          onPress={() => source.set(drama('900'))}
          accessibilityLabel='切换来源'
        >
          {'切换来源'}
        </Button>
        <Button
          variant='outline'
          onPress={() => context?.select('200')}
          accessibilityLabel='选择第二季'
        >
          {'选择第二季'}
        </Button>
        <Button
          variant='outline'
          onPress={() => context?.select('300')}
          accessibilityLabel='选择预告季'
        >
          {'选择预告季'}
        </Button>
        <Button
          variant='outline'
          onPress={() => context?.select('400')}
          accessibilityLabel='选择不可播季'
        >
          {'选择不可播季'}
        </Button>
        <Button
          variant='outline'
          onPress={() => context?.select('100')}
          accessibilityLabel='选择原季'
        >
          {'选择原季'}
        </Button>
        <Button
          variant='outline'
          onPress={() => context?.select('999')}
          accessibilityLabel='选择未知季'
        >
          {'选择未知季'}
        </Button>
        <Button variant='outline' onPress={() => context?.retry()} accessibilityLabel='重试系列'>
          {'重试系列'}
        </Button>
        <Button variant='outline' onPress={resolveNext} accessibilityLabel='解析下一季'>
          {'解析下一季'}
        </Button>
        <Button
          variant='outline'
          onPress={() => {
            void context?.retryNext();
          }}
          accessibilityLabel='重试下一季'
        >
          {'重试下一季'}
        </Button>
        <Button
          variant='outline'
          onPress={() => context?.cancelNext()}
          accessibilityLabel='取消下一季'
        >
          {'取消下一季'}
        </Button>
        <Button variant='outline' onPress={() => complete(count)} accessibilityLabel='完成当前'>
          {'完成当前'}
        </Button>
        <Button variant='outline' onPress={() => complete(1)} accessibilityLabel='完成旧首屏'>
          {'完成旧首屏'}
        </Button>
        <Button variant='outline' onPress={() => complete(2)} accessibilityLabel='完成旧关系'>
          {'完成旧关系'}
        </Button>
        <Button variant='outline' onPress={() => complete(3)} accessibilityLabel='完成旧详情'>
          {'完成旧详情'}
        </Button>
        <Each
          of={[
            'known',
            'upcoming',
            'unavailable',
            'gap',
            'duplicate-next',
            'duplicate-current',
            'last',
          ]}
        >
          {(mode) => (
            <Button
              variant='outline'
              onPress={() => complete(count, mode())}
              accessibilityLabel={`系列:${mode()}`}
            >
              {`系列:${mode()}`}
            </Button>
          )}
        </Each>
        <Button
          variant='outline'
          onPress={() => complete(count, 'type')}
          accessibilityLabel='错误类型'
        >
          {'错误类型'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'none')}
          accessibilityLabel='无下一季'
        >
          {'无下一季'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'zero')}
          accessibilityLabel='零季关系'
        >
          {'零季关系'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'invalid')}
          accessibilityLabel='坏系列数据'
        >
          {'坏系列数据'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'upcoming')}
          accessibilityLabel='预告关系'
        >
          {'预告关系'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'identity')}
          accessibilityLabel='错误身份'
        >
          {'错误身份'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'video')}
          accessibilityLabel='错误首集'
        >
          {'错误首集'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'locked')}
          accessibilityLabel='锁定首集'
        >
          {'锁定首集'}
        </Button>
        <Button
          variant='outline'
          onPress={() => {
            pending.get(count)?.reject();
            pending.delete(count);
          }}
          accessibilityLabel='失败当前'
        >
          {'失败当前'}
        </Button>
        <Button
          variant='outline'
          onPress={() => {
            pending
              .get(count)
              ?.reject(new Error('https://internal.fixture/private?token=never-expose'));
            pending.delete(count);
          }}
          accessibilityLabel='敏感错误当前'
        >
          {'敏感错误当前'}
        </Button>
        <Button
          variant='outline'
          onPress={() => {
            pending.get(count)?.reject(
              Object.assign(new Error('https://internal.fixture/timeout?token=never-expose'), {
                code: 'UPSTREAM_TIMEOUT',
              }),
            );
            pending.delete(count);
          }}
          accessibilityLabel='超时错误当前'
        >
          {'超时错误当前'}
        </Button>
        <Button variant='outline' onPress={() => mounted.set(false)} accessibilityLabel='移除系列'>
          {'移除系列'}
        </Button>
      </View>
      <Text class='line-clamp-6'>{events().join('|')}</Text>
      <If when={mounted()}>
        <Owner />
      </If>
    </View>
  );
}
