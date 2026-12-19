import { cleanup, signal, Text, View } from 'nsh';
import { Button } from 'nsh-longbridge';
import { createSeasons } from '../src/seasons';
import { createSeasonDetail } from '../src/season-detail';

import type {
  Drama,
  SeriesDetail,
  SeriesSeason,
  SeriesSeasonsResult,
} from '../../core-client/src/index';

const episodes = (id: string) => [
  { index: 1, video_id: `${id}1`, locked: false },
  { index: 2, video_id: `${id}2`, locked: false },
];
const drama = (id: string, type = '1'): Drama => ({
  series_id: id,
  content_type: type,
  title: `作品${id}`,
  cover: '',
  intro: '',
  episode_count: 2,
});
const season = (id: string, type = '1'): SeriesSeason => ({
  drama: drama(id, type),
  playable: id !== '300' && id !== '400',
  upcoming: id === '300',
  ...(id !== '300' && id !== '400' ? { first_video_id: `${id}1` } : {}),
});

/** Deferred reads ignore abort deliberately; no playback or persistence adapter is installed. */
export function SeasonDetailFixture() {
  const active = signal(false);
  const mounted = signal(true);
  const source = signal<Drama | SeriesDetail>(drama('100'));
  const events = signal<string[]>([]);
  const log = (event: string) => events.update((all) => [...all, event]);
  let count = 0;
  let deferOriginalSeasons = false;
  let completeSeasons: ((value: SeriesSeasonsResult) => void) | undefined;
  const tasks = new Map<
    number,
    { id: string; type: string; resolve: (value: unknown) => void; reject: (error: Error) => void }
  >();
  let select: ((id: string) => boolean) | undefined;
  let retry: (() => void) | undefined;
  let retrySeasons: (() => void) | undefined;
  function Owner() {
    const request = async <T,>(path: string, abort?: AbortSignal, body?: unknown): Promise<T> => {
      if (body !== undefined) throw new Error('Unexpected write');
      const url = new URL(path, 'http://127.0.0.1');
      const id = url.searchParams.get('series_id') ?? '';
      const type = url.searchParams.get('content_type') ?? '';
      if (url.pathname === '/api/v1/series/seasons') {
        if (id === '100' && deferOriginalSeasons) {
          return new Promise<unknown>((resolve) => {
            completeSeasons = resolve;
          }) as Promise<T>;
        }
        return {
          items: id === '100'
            ? [season('200'), season('100', source().content_type), season('300'), season('400')]
            : [],
        } as T;
      }
      if (url.pathname !== '/api/v1/series/detail') throw new Error('Unexpected side-effect read');
      const requestId = ++count;
      log(`read${requestId}:${id}:${type}`);
      abort?.addEventListener('abort', () => log(`abort${requestId}`));
      return new Promise<unknown>((resolve, reject) => {
        tasks.set(requestId, { id, type, resolve, reject });
      }) as Promise<T>;
    };
    const seasons = createSeasons(request, source, active);
    const browse = createSeasonDetail(request, seasons, active);
    select = seasons.select;
    retry = browse.retry;
    retrySeasons = seasons.retry;
    cleanup(() => {
      select = undefined;
      retry = undefined;
      retrySeasons = undefined;
    });
    return (
      <View testID='season-detail-owner'>
        <Text>{`selected:${seasons.selectedId()}`}</Text>
        <Text>{`selected-type:${seasons.selectedDrama()?.content_type ?? 'none'}`}</Text>
        <Text>{`availability:${seasons.availability()}`}</Text>
        <Text>
          {`detail:${browse.drama()?.series_id ?? 'none'}:${
            browse.drama()?.content_type ?? 'none'
          }`}
        </Text>
        <Text>{`summary:${browse.summary()?.series_id ?? 'none'}`}</Text>
        <Text>{`summary-title:${browse.summary()?.title ?? 'none'}`}</Text>
        <Text>
          {`episodes:${
            browse
              .drama()
              ?.episodes?.map((item) => item.video_id)
              .join(',') ?? 'none'
          }`}
        </Text>
        <Text>{`loading:${browse.loading()}`}</Text>
        <Text>
          {`metadata:${
            browse.detail()
              ? `${browse.detail()!.actors.length}:${browse.detail()!.related.length}`
              : 'unread'
          }`}
        </Text>
        <Text>
          {`actor-ids:${
            browse
              .detail()
              ?.actors.map((actor) => actor.actor_id ?? 'none')
              .join(',') ?? 'none'
          }`}
        </Text>
        <Text>
          {`related-ids:${
            browse
              .detail()
              ?.related.map((item) => item.series_id)
              .join(',') ?? 'none'
          }`}
        </Text>
        <Text>
          {`actor-avatars:${
            browse
              .detail()
              ?.actors.map((actor) => actor.avatar)
              .join('|') ?? 'none'
          }`}
        </Text>
        <Text>
          {`related-episodes:${
            browse.detail()?.related.some((item) => item.episodes !== undefined)
              ? 'present'
              : 'none'
          }`}
        </Text>
        <Text>{`error:${browse.error()}`}</Text>
      </View>
    );
  }
  const complete = (requestId: number, mode = 'valid') => {
    const task = tasks.get(requestId);
    if (!task) return;
    if (mode === 'sensitive') {
      task.reject(new Error('https://internal.fixture/private?token=never-expose'));
    } else {
      const detail = {
        ...drama(
          mode === 'identity' ? '999' : task.id,
          mode === 'type'
            ? '999'
            : mode === 'enriched'
            ? '1004'
            : mode === 'type-one'
            ? '1'
            : task.type,
        ),
        episodes: episodes(task.id),
      };
      task.resolve(
        mode === 'duplicate'
          ? { ...detail, episodes: [detail.episodes[0], detail.episodes[0]] }
          : mode === 'missing-type'
          ? { ...detail, content_type: undefined }
          : mode === 'malformed'
          ? { ...detail, episodes: [{ ...detail.episodes[0], index: 0 }] }
          : mode === 'sparse'
          ? { ...detail, title: '', cover: '', intro: '' }
          : mode === 'extras'
          ? {
            ...detail,
            actors: [
              { actor_id: '9007199254740993', name: '演员甲', avatar: '' },
              { name: '演员乙', avatar: '' },
            ],
            related: [drama('9007199254740992')],
          }
          : mode === 'invalid-extras'
          ? { ...detail, actors: null, related: [] }
          : detail,
      );
    }
    tasks.delete(requestId);
  };
  return (
    <View class='flex-1 bg-background'>
      <View class='flex-row flex-wrap'>
        <Button variant='outline' onPress={() => active.set(true)} accessibilityLabel='激活浏览'>
          {'激活浏览'}
        </Button>
        <Button variant='outline' onPress={() => active.set(false)} accessibilityLabel='隐藏浏览'>
          {'隐藏浏览'}
        </Button>
        <Button
          variant='outline'
          onPress={() => {
            deferOriginalSeasons = true;
            source.set({ ...drama('100'), content_type: undefined });
          }}
          accessibilityLabel='使用缺类型来源'
        >
          {'使用缺类型来源'}
        </Button>
        <Button
          variant='outline'
          onPress={() => {
            const resolve = completeSeasons;
            completeSeasons = undefined;
            resolve?.({
              items: [season('200'), season('100', '1004'), season('300'), season('400')],
            });
          }}
          accessibilityLabel='补全原季类型'
        >
          {'补全原季类型'}
        </Button>
        <Button
          variant='outline'
          onPress={() => retrySeasons?.()}
          accessibilityLabel='重读系列元数据'
        >
          {'重读系列元数据'}
        </Button>
        <Button
          variant='outline'
          onPress={() => {
            const resolve = completeSeasons;
            completeSeasons = undefined;
            resolve?.({
              items: [season('200'), season('100', '1'), season('300'), season('400')],
            });
          }}
          accessibilityLabel='原季元数据改为类型一'
        >
          {'原季元数据改为类型一'}
        </Button>
        <Button variant='outline' onPress={() => select?.('100')} accessibilityLabel='浏览原季'>
          {'浏览原季'}
        </Button>
        <Button variant='outline' onPress={() => select?.('200')} accessibilityLabel='浏览第二季'>
          {'浏览第二季'}
        </Button>
        <Button variant='outline' onPress={() => select?.('300')} accessibilityLabel='浏览预告季'>
          {'浏览预告季'}
        </Button>
        <Button variant='outline' onPress={() => select?.('400')} accessibilityLabel='浏览不可播季'>
          {'浏览不可播季'}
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
          onPress={() => source.set(drama('100'))}
          accessibilityLabel='返回原来源'
        >
          {'返回原来源'}
        </Button>
        <Button
          variant='outline'
          onPress={() => source.set(drama('100', '2'))}
          accessibilityLabel='更换内容类型'
        >
          {'更换内容类型'}
        </Button>
        <Button
          variant='outline'
          onPress={() =>
            source.set({ ...drama('900'), episodes: episodes('900'), actors: [], related: [] })}
          accessibilityLabel='使用已有详情'
        >
          {'使用已有详情'}
        </Button>
        <Button
          variant='outline'
          onPress={() => source.set({ ...drama('900'), episodes: episodes('900') })}
          accessibilityLabel='仅提供已有选集'
        >
          {'仅提供已有选集'}
        </Button>
        <Button
          variant='outline'
          onPress={() => source.set(drama('200'))}
          accessibilityLabel='独立浏览第二季来源'
        >
          {'独立浏览第二季来源'}
        </Button>
        <Button
          variant='outline'
          onPress={() =>
            source.set({
              ...drama('900'),
              episodes: episodes('900'),
              actors: [
                {
                  actor_id: '9007199254740993',
                  name: '  主演  ',
                  avatar: 'http://127.0.0.1/private',
                },
                { actor_id: '9007199254740993', name: '重复主演', avatar: '' },
                { actor_id: '0', name: '无编号演员', avatar: '' },
                { name: '无编号演员', avatar: '' },
                { name: '名'.repeat(101), avatar: '' },
                { name: '演员\n姓名', avatar: '' },
                { name: '配角', avatar: 'x'.repeat(2049) },
              ],
              related: [
                drama('900'),
                { ...drama('901'), episodes: episodes('901') },
                drama('901', '7'),
                drama('902', '1003'),
                drama('903', '9'),
                drama('0'),
                drama('904', '7'),
              ],
            })}
          accessibilityLabel='提供需归一的完整详情'
        >
          {'提供需归一的完整详情'}
        </Button>
        <Button
          variant='outline'
          onPress={() =>
            source.set({
              ...drama('900'),
              episodes: episodes('900'),
              actors: Array.from({ length: 2049 }, (_, index) => ({
                name: `演员${index}`,
                avatar: '',
              })),
              related: [],
            })}
          accessibilityLabel='提供超量演员详情'
        >
          {'提供超量演员详情'}
        </Button>
        <Button
          variant='outline'
          onPress={() =>
            source.set({
              ...drama('900'),
              episodes: episodes('900'),
              actors: [],
              related: Array.from({ length: 2049 }, (_, index) => drama(String(index + 1000))),
            })}
          accessibilityLabel='提供超量相关详情'
        >
          {'提供超量相关详情'}
        </Button>
        <Button
          variant='outline'
          onPress={() =>
            source.set({
              ...drama('900'),
              episodes: episodes('900'),
              actors: [],
              related: [{ ...drama('901'), episode_count: 10001 }],
            })}
          accessibilityLabel='提供超大相关集数'
        >
          {'提供超大相关集数'}
        </Button>
        <Button variant='outline' onPress={() => retry?.()} accessibilityLabel='重试详情'>
          {'重试详情'}
        </Button>
        <Button variant='outline' onPress={() => complete(count)} accessibilityLabel='完成当前详情'>
          {'完成当前详情'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'enriched')}
          accessibilityLabel='完成补全类型详情'
        >
          {'完成补全类型详情'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'type-one')}
          accessibilityLabel='完成类型一详情'
        >
          {'完成类型一详情'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(1, 'type-one')}
          accessibilityLabel='完成旧类型一详情'
        >
          {'完成旧类型一详情'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'extras')}
          accessibilityLabel='完成扩展详情'
        >
          {'完成扩展详情'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'invalid-extras')}
          accessibilityLabel='非法扩展详情'
        >
          {'非法扩展详情'}
        </Button>
        <Button variant='outline' onPress={() => complete(1)} accessibilityLabel='完成旧详情'>
          {'完成旧详情'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'identity')}
          accessibilityLabel='错误详情身份'
        >
          {'错误详情身份'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'type')}
          accessibilityLabel='错误内容类型'
        >
          {'错误内容类型'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'duplicate')}
          accessibilityLabel='重复选集'
        >
          {'重复选集'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'malformed')}
          accessibilityLabel='非法选集'
        >
          {'非法选集'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'missing-type')}
          accessibilityLabel='省略内容类型'
        >
          {'省略内容类型'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'sparse')}
          accessibilityLabel='返回空元数据'
        >
          {'返回空元数据'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(count, 'sensitive')}
          accessibilityLabel='敏感详情错误'
        >
          {'敏感详情错误'}
        </Button>
        <Button variant='outline' onPress={() => mounted.set(false)} accessibilityLabel='移除浏览'>
          {'移除浏览'}
        </Button>
      </View>
      <Text class='line-clamp-6'>{events().join('|')}</Text>
      <If when={mounted()}>
        <Owner />
      </If>
    </View>
  );
}
