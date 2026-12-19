import { cleanup, signal, Text, View } from 'nsh';
import { Button } from 'nsh-longbridge';
import { createCategory } from '../src/category';
import { bindDiagnosticsConsent } from '../src/diagnostics';

import type { CategoryResult } from '../../core-client/src/index';

export const categoryRows = [
  {
    type: 'genre',
    label: '体裁',
    options: [
      { id: 'short_play', label: '短剧' },
      { id: 'comic_series', label: '漫剧' },
    ],
  },
  {
    type: 'category_dim_theme',
    label: '主题',
    options: [
      { id: 'cate_165', label: '悬疑' },
      { id: 'cate_2', label: '都市' },
    ],
  },
  {
    type: 'sort',
    label: '推荐',
    options: [
      { id: 'hot_collect', label: '最高收藏' },
      { id: 'hot_score', label: '最热门' },
      { id: 'online_time', label: '最新' },
    ],
  },
];

/** Ignores abort deliberately: late-result ownership is independent of transport cooperation. */
export function CategoryStateFixture() {
  const active = signal(false);
  const provider = signal('hongguo');
  const shown = signal(true);
  const events = signal<string[]>([]);
  // Diagnostics tests drive consent here; the product binds the same source from settings.
  const diagnosticsConsent = signal(false);
  bindDiagnosticsConsent(() => diagnosticsConsent());
  const log = (event: string) => events.update((all) => [...all, event]);
  const pending = new Map<number, { resolve: (value: unknown) => void; reject: () => void }>();
  let number = 0;
  let category: ReturnType<typeof createCategory> | undefined;
  let syncProvider: (() => void) | undefined;
  function Owner() {
    const owned = createCategory(
      async <T,>(path: string, abort?: AbortSignal, body?: unknown) => {
        if (body !== undefined) throw new Error('Category must be read-only');
        const id = ++number;
        log(`read${id}:${path}`);
        abort?.addEventListener('abort', () => log(`abort${id}`));
        return new Promise<unknown>((resolve, reject) =>
          pending.set(id, {
            resolve,
            reject: () => reject(new Error('合成失败')),
          })
        ) as Promise<T>;
      },
      active,
      provider,
      (sync) => {
        syncProvider = sync;
      },
    );
    category = owned;
    cleanup(() => {
      category = undefined;
      syncProvider = undefined;
    });
    return (
      <View testID='category-owner'>
        <Text>{`provider:${owned.provider()}`}</Text>
        <Text class='line-clamp-2'>
          {`ids:${
            owned
              .data()
              ?.items.map((item) => item.series_id)
              .join(',') ?? 'none'
          }`}
        </Text>
        <Text>
          {`choices:${
            owned
              .choices('sort')
              .map((item) => item.value || 'all')
              .join(',')
          }`}
        </Text>
        <Text>
          {`themes:${
            owned
              .choices('category_dim_theme')
              .map((item) => item.value || 'all')
              .join(',')
          }`}
        </Text>
        <Text>{`selection:${owned.key()}`}</Text>
        <Text>{`loading:${owned.loading()}`}</Text>
        <Text>{owned.error() ? 'category-error' : 'no-error'}</Text>
      </View>
    );
  }
  const complete = (id: number, empty = false, stalled = false, many = false) => {
    const response: CategoryResult = {
      items: empty
        ? []
        : (many ? Array.from({ length: 150 }, (_, i) => i + 1) : [1, 2, 2]).map((i) => ({
          series_id: String(i),
          title: `作品${i}`,
          cover: '',
          intro: '',
        })),
      has_more: true,
      next_offset: stalled ? 0 : id * 15,
      session_id: `session-${id}`,
      ...(id === 1
        ? { filters: categoryRows }
        : id === 3
        ? {
          filters: categoryRows.map((row) =>
            row.type === 'category_dim_theme'
              ? { ...row, options: row.options.slice(0, 1) }
              : row
          ),
        }
        : {}),
    };
    pending.get(id)?.resolve(response);
    pending.delete(id);
  };
  return (
    <View class='flex-1 bg-background'>
      <View class='flex-row flex-wrap'>
        <Button variant='outline' onPress={() => active.set(true)} accessibilityLabel='激活分类'>
          {'激活分类'}
        </Button>
        <Button
          variant='outline'
          onPress={() => {
            provider.set('xifan');
            syncProvider?.();
          }}
          accessibilityLabel='切换来源'
        >
          {'切换来源'}
        </Button>
        <Button
          variant='outline'
          onPress={() => {
            provider.set('hongguo');
            syncProvider?.();
          }}
          accessibilityLabel='切回来源'
        >
          {'切回来源'}
        </Button>
        <Button
          variant='outline'
          onPress={() => diagnosticsConsent.set(!diagnosticsConsent())}
          accessibilityLabel='发送诊断数据'
        >
          {'发送诊断数据'}
        </Button>
        <Button variant='outline' onPress={() => active.set(false)} accessibilityLabel='隐藏分类'>
          {'隐藏分类'}
        </Button>
        <Button variant='outline' onPress={() => complete(1)} accessibilityLabel='完成首屏'>
          {'完成首屏'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(number, false, false, true)}
          accessibilityLabel='完成大量首屏'
        >
          {'完成大量首屏'}
        </Button>
        <Button variant='outline' onPress={() => complete(number)} accessibilityLabel='完成当前'>
          {'完成当前'}
        </Button>
        <Button variant='outline' onPress={() => complete(2)} accessibilityLabel='完成旧续页'>
          {'完成旧续页'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(number, true)}
          accessibilityLabel='完成空页'
        >
          {'完成空页'}
        </Button>
        <Button
          variant='outline'
          onPress={() => complete(number, true, true)}
          accessibilityLabel='完成坏游标'
        >
          {'完成坏游标'}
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
            category?.loadMore();
            category?.loadMore();
          }}
          accessibilityLabel='追加分类'
        >
          {'追加分类'}
        </Button>
        <Button variant='outline' onPress={() => category?.clear()} accessibilityLabel='清除筛选'>
          {'清除筛选'}
        </Button>
        <Button variant='outline' onPress={() => category?.retry()} accessibilityLabel='重试分类'>
          {'重试分类'}
        </Button>
        <Button
          variant='outline'
          onPress={() => category?.change('category_dim_theme', 'cate_165')}
          accessibilityLabel='悬疑筛选'
        >
          {'悬疑筛选'}
        </Button>
        <Button
          variant='outline'
          onPress={() => category?.change('genre', 'comic_series')}
          accessibilityLabel='漫剧筛选'
        >
          {'漫剧筛选'}
        </Button>
        <Button variant='outline' onPress={() => shown.set(false)} accessibilityLabel='移除分类'>
          {'移除分类'}
        </Button>
      </View>
      <Text class='line-clamp-3'>{events().join('|')}</Text>
      <If when={shown()}>
        <Owner />
      </If>
    </View>
  );
}
