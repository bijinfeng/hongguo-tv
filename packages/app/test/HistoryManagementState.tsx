import { signal, Text, View, type ViewRef } from 'nsh';
import { Button } from 'nsh-longbridge';
import type { ProductTarget } from '../../ui/src/index';
import { History as DesktopHistory } from '../src/desktop/History';
import { History as TvHistory } from '../src/tv/History';

import type { Library, LibraryKind } from '../../core-client/src/index';

import type { HistoryOperation } from '../src/library-state';
import type { Store } from '../src/store';

const first = '9007199254740992';
const second = '9007199254740993';
const initial: Library = {
  owner_id: '',
  favorites: Array.from({ length: 14 }, (_, index) => ({
    drama: {
      series_id: index === 0 ? first : index === 1 ? second : String(8000 + index),
      title: `合成收藏${index + 1}`,
      cover: '',
      intro: '',
    },
    favorite_at: 100 - index,
  })),
  entries: Array.from({ length: 14 }, (_, index) => ({
    drama: {
      series_id: index === 0 ? first : index === 1 ? second : String(8000 + index),
      title: index === 1
        ? '合成的很长很长的短剧名称，用来检查管理模式的完整复选框名称'
        : `合成观看记录${index + 1}`,
      cover: '',
      intro: '',
    },
    episode: index + 1,
    position: 30,
    duration: 120,
    last_played_at: 100 - index,
  })),
};

const providerSample: Library = {
  owner_id: '',
  favorites: [
    {
      drama: {
        provider_id: 'hongguo',
        series_id: '7001',
        title: '红果收藏',
        cover: '',
        intro: '',
      },
      favorite_at: 2,
    },
    {
      drama: {
        provider_id: 'xifan',
        series_id: 'xf-same',
        title: '红果收藏',
        cover: '',
        intro: '',
      },
      favorite_at: 1,
    },
  ],
  entries: [
    {
      drama: {
        provider_id: 'hongguo',
        series_id: '9007199254740992',
        title: '同名短剧',
        cover: '',
        intro: '',
      },
      episode: 1,
      position: 30,
      duration: 120,
      last_played_at: 4,
    },
    {
      drama: {
        provider_id: 'xifan',
        series_id: '9007199254740992',
        title: '同名短剧',
        cover: '',
        intro: '',
      },
      episode: 2,
      position: 40,
      duration: 120,
      last_played_at: 3,
    },
    {
      drama: {
        provider_id: 'xifan',
        series_id: 'xf-other',
        title: '西饭另一部',
        cover: '',
        intro: '',
      },
      episode: 1,
      position: 10,
      duration: 100,
      last_played_at: 2,
    },
  ],
};

/** Explicit synthetic edge regression around the production History component.
 * Real playback, transport receipts and persistence are owned by host acceptance.
 */
export function HistoryManagementStateFixture(props: { target: ProductTarget }) {
  const snapshot = signal<Library | undefined>(initial);
  const active = signal(true);
  const account = signal({ owner_id: '', owner_epoch: 'a'.repeat(32) });
  const libraryKind = signal<LibraryKind>('history');
  const job = signal<HistoryOperation | undefined>(undefined);
  const completedHistory = signal<HistoryOperation | undefined>(undefined);
  const completedFavorites = signal<HistoryOperation | undefined>(undefined);
  let jobCategory: LibraryKind = 'history';
  const mode = signal<'success' | 'partial' | 'unresolved' | 'slow' | 'interrupt'>('success');
  const unavailable = signal(false);
  const calls = signal<string[]>([]);
  const opened = signal('none');
  const alternatePresses = signal(0);
  const alternateFocused = signal(false);
  let deferredRetry = false;
  const detailFlow = signal(false);
  let detailSource: (() => void) | undefined;
  let alternate: ViewRef | undefined;
  let sequence = 0;
  let intent = 0;
  const entries = () => snapshot()?.entries ?? [];
  const items = (category: LibraryKind) =>
    category === 'history' ? entries() : (snapshot()?.favorites ?? []);
  const identity = (entry: { drama: { provider_id?: string; series_id: string } }) =>
    `${entry.drama.provider_id ?? 'hongguo'}:${entry.drama.series_id}`;
  const nativeId = (value: string) => value.slice(value.indexOf(':') + 1);
  const publish = (ids: readonly string[], category: LibraryKind = 'history') => {
    const current = snapshot();
    const removed = new Set(ids);
    if (current) {
      snapshot.set({
        ...current,
        entries: category === 'history'
          ? current.entries.filter((entry) => !removed.has(identity(entry)))
          : current.entries,
        favorites: category === 'favorites'
          ? current.favorites.filter((entry) => !removed.has(identity(entry)))
          : current.favorites,
      });
    }
  };
  const settle = async (current: HistoryOperation, category: LibraryKind, retry = false) => {
    await new Promise<void>((resolve) =>
      setTimeout(resolve, mode() === 'slow' || retry ? 500 : 30)
    );
    if (retry && current.status === 'unresolved') {
      job.set({ ...current, status: 'partial', error: '合成回执确认原删除失败' });
      return;
    }
    const ids = current.remainingIds;
    if (!retry && mode() === 'partial') {
      const completed = ids.slice(0, 1);
      publish(completed, category);
      job.set({
        ...current,
        completedIds: completed,
        remainingIds: ids.slice(1),
        status: 'partial',
        error: '合成存储失败',
      });
    } else if (!retry && mode() === 'unresolved') {
      job.set({ ...current, status: 'unresolved', error: '合成回执丢失' });
    } else {
      publish(ids, category);
      const complete: HistoryOperation = {
        ...current,
        completedIds: current.ids,
        remainingIds: [],
        status: 'complete',
        error: '',
      };
      (category === 'history' ? completedHistory : completedFavorites).set(complete);
      job.set(complete);
      if (mode() === 'interrupt') {
        requestAnimationFrame(() => {
          intent++;
          alternate?.focus();
        });
      }
    }
  };
  const start = (category: LibraryKind, kind: 'remove' | 'clear', ids: readonly string[]) => {
    if (!snapshot() || snapshot()?.owner_id !== account().owner_id) {
      throw new Error('合成 owner 不可管理');
    }
    const current = job();
    if (current && current.status !== 'complete') return Promise.resolve();
    const exact = items(category).filter((entry) => ids.includes(identity(entry)));
    const exactIds = exact.map((entry) => entry.drama.series_id);
    const targets = exact.map((entry) => ({
      providerId: entry.drama.provider_id ?? 'hongguo',
      seriesId: entry.drama.series_id,
    }));
    calls.update((items) => [
      ...items,
      `${category === 'favorites' ? 'favorites:' : ''}${kind}:${exactIds.join(',')}`,
    ]);
    const next: HistoryOperation = {
      id: ++sequence,
      ownerId: account().owner_id,
      kind,
      ids: exact.map(identity),
      completedIds: [],
      remainingIds: exact.map(identity),
      targets,
      completedTargets: [],
      remainingTargets: targets,
      clearProviders: exact.length ? [...new Set(targets.map((target) => target.providerId))] : [],
      completedProviders: [],
      status: 'pending',
      error: '',
    };
    jobCategory = category;
    job.set(next);
    return settle(next, category);
  };
  const library = Object.assign(() => snapshot(), {
    state: () => (snapshot() ? ('ready' as const) : ('loading' as const)),
    loading: () => !snapshot(),
    error: () => undefined,
    refetch: async () => {},
  });
  const management = (category: LibraryKind) => ({
    operation: () =>
      jobCategory === category
        ? job()
        : (category === 'history' ? completedHistory : completedFavorites)(),
    remove: (ids: readonly string[]) => start(category, 'remove', ids),
    clear: () => start(category, 'clear', items(category).map(identity)),
    retry: async (id: number) => {
      const current = job();
      if (!current || id !== current.id || jobCategory !== category) return Promise.resolve();
      if (deferredRetry) await new Promise<void>((resolve) => setTimeout(resolve, 50));
      calls.update((items) => [
        ...items,
        `retry:${current.status}:${current.remainingIds.map(nativeId).join(',')}`,
      ]);
      job.set({ ...current, status: 'pending', error: '' });
      return settle(current, category, true);
    },
  });
  const ports = {
    target: props.target,
    library,
    entries,
    favorites: () => snapshot()?.favorites ?? [],
    account,
    libraryKind,
    setLibraryKind: (kind: LibraryKind) => libraryKind.set(kind),
    activePage: (name: string) => name === 'history' && active(),
    noteFocusIntent: () => {
      intent++;
    },
    rememberSource: (restore: () => void) => {
      detailSource = restore;
    },
    focusGuard: () => {
      const owned = intent;
      return () => owned === intent;
    },
    focusPrimary() {},
    restoreFocus() {},
    providers: () => [],
    providerState: () => 'ready' as const,
    providerName: (providerId?: string) =>
      providerId === 'xifan' ? '西饭' : providerId === 'hongguo' ? '红果' : (providerId ?? '红果'),
    providerAvailable: (providerId?: string) => !(providerId === 'xifan' && unavailable()),
    settingsPage: () => opened.set('settings'),
    navigate: (name: string) => opened.set(name),
    open: (drama: { series_id: string }, restore?: () => void) => {
      opened.set(drama.series_id);
      if (detailFlow()) {
        detailSource = restore;
        active.set(false);
      }
    },
    historyManagement: management('history'),
    favoritesManagement: management('favorites'),
  } as unknown as Store;
  return (
    <>
      <View class='flex-1 bg-background gap-3 p-4'>
        <View class='flex-row flex-wrap gap-3'>
          <Button
            testID='history-fixture-defer-retry'
            onPress={() => {
              deferredRetry = true;
            }}
            accessibilityLabel='合成延迟重试开始'
          >
            {'合成延迟重试开始'}
          </Button>
          <Each of={['success', 'partial', 'unresolved', 'slow', 'interrupt'] as const}>
            {(value) => (
              <Button
                variant='outline'
                testID={`history-fixture-${value()}`}
                onPress={() => mode.set(value())}
                accessibilityLabel={`合成 ${value()}`}
              >
                {`合成 ${value()}`}
              </Button>
            )}
          </Each>
          <Button
            variant='outline'
            testID='history-fixture-alternate'
            ref={(ref) => {
              alternate = ref;
            }}
            onFocus={() => alternateFocused.set(true)}
            onBlur={() => alternateFocused.set(false)}
            onPress={() => {
              intent++;
              alternatePresses.set(alternatePresses() + 1);
            }}
            accessibilityLabel='另一操作'
          >
            {'另一操作'}
          </Button>
          <Button
            variant='outline'
            testID='history-fixture-detail-flow'
            onPress={() => detailFlow.set(true)}
            accessibilityLabel='合成详情返回流程'
          >
            {'合成详情返回流程'}
          </Button>
          <If when={detailFlow() && !active()}>
            <Button
              variant='outline'
              testID='history-fixture-detail-remove'
              onPress={() => publish([`hongguo:${opened()}`], 'favorites')}
              accessibilityLabel='合成详情取消当前收藏'
            >
              {'合成详情取消当前收藏'}
            </Button>
            <Button
              variant='outline'
              testID='history-fixture-detail-clear'
              onPress={() => publish(items('favorites').map(identity), 'favorites')}
              accessibilityLabel='合成详情清空收藏'
            >
              {'合成详情清空收藏'}
            </Button>
            <Button
              variant='outline'
              testID='history-fixture-detail-return'
              onPress={() => {
                intent++;
                active.set(true);
                alternate?.focus();
                const owned = intent;
                requestAnimationFrame(() =>
                  requestAnimationFrame(() => {
                    if (owned === intent) detailSource?.();
                  })
                );
              }}
              accessibilityLabel='返回片库'
            >
              {'返回片库'}
            </Button>
          </If>
          <Button
            variant='outline'
            testID='history-fixture-native-focus'
            onPress={() => {
              // Isolate lifecycle ownership from focusGuard's separate newer-input boundary.
              // This synthetic system handoff deliberately does not increment input intent.
              alternate?.focus();
            }}
            accessibilityLabel='合成原生焦点转移'
          >
            {'合成原生焦点转移'}
          </Button>
          <Button
            variant='outline'
            testID='history-fixture-active'
            onPress={() => {
              intent++;
              active.set(!active());
            }}
            accessibilityLabel='切换页面'
          >
            {'切换页面'}
          </Button>
          <Button
            variant='outline'
            testID='history-fixture-signed-in'
            onPress={() => {
              const current = snapshot();
              account.set({ owner_id: '123', owner_epoch: 'b'.repeat(32) });
              if (current) snapshot.set({ ...current, owner_id: '123' });
            }}
            accessibilityLabel='合成账号片库'
          >
            {'合成账号片库'}
          </Button>
          <Button
            variant='outline'
            testID='history-fixture-epoch'
            onPress={() => {
              setTimeout(() => account.set({ ...account(), owner_epoch: 'c'.repeat(32) }), 500);
            }}
            accessibilityLabel='合成同账号新会话'
          >
            {'合成同账号新会话'}
          </Button>
          <Button
            variant='outline'
            testID='history-fixture-owner'
            onPress={() => {
              const current = snapshot();
              if (current) {
                snapshot.set({ ...current, owner_id: current.owner_id ? '' : 'foreign' });
              }
            }}
            accessibilityLabel='切换 owner'
          >
            {'切换 owner'}
          </Button>
          <Button
            variant='outline'
            testID='history-fixture-unloaded'
            onPress={() => snapshot.set(undefined)}
            accessibilityLabel='未加载'
          >
            {'未加载'}
          </Button>
          <Button
            variant='outline'
            testID='history-fixture-drop-first'
            onPress={() => publish([`hongguo:${first}`])}
            accessibilityLabel='合成快照移除首条'
          >
            {'合成快照移除首条'}
          </Button>
          <Button
            variant='outline'
            testID='history-fixture-restore-first'
            onPress={() => {
              const current = snapshot();
              if (current && !current.entries.some((entry) => entry.drama.series_id === first)) {
                snapshot.set({ ...current, entries: [initial.entries[0], ...current.entries] });
              }
            }}
            accessibilityLabel='合成新观看恢复首条'
          >
            {'合成新观看恢复首条'}
          </Button>
          <Button
            variant='outline'
            testID='history-fixture-duplicate-first'
            onPress={() => {
              const current = snapshot();
              if (current) {
                snapshot.set({ ...current, entries: [current.entries[0], ...current.entries] });
              }
            }}
            accessibilityLabel='合成重复首条'
          >
            {'合成重复首条'}
          </Button>
          <Button
            variant='outline'
            testID='history-fixture-providers'
            onPress={() => {
              unavailable.set(false);
              account.set({ owner_id: '', owner_epoch: 'a'.repeat(32) });
              snapshot.set({
                ...providerSample,
                entries: [...providerSample.entries],
                favorites: [...providerSample.favorites],
              });
              libraryKind.set('history');
            }}
            accessibilityLabel='合成多来源片库'
          >
            {'合成多来源片库'}
          </Button>
          <Button
            variant='outline'
            testID='history-fixture-provider-disabled'
            onPress={() => unavailable.set(true)}
            accessibilityLabel='停用西饭来源'
          >
            {'停用西饭来源'}
          </Button>
          <Button
            variant='outline'
            testID='history-fixture-initial'
            onPress={() => {
              unavailable.set(false);
              account.set({ owner_id: '', owner_epoch: 'a'.repeat(32) });
              snapshot.set({
                ...initial,
                entries: [...initial.entries],
                favorites: [...initial.favorites],
              });
              libraryKind.set('history');
            }}
            accessibilityLabel='恢复单来源片库'
          >
            {'恢复单来源片库'}
          </Button>
        </View>
        <Text>
          {`synthetic · mode:${mode()} · active:${active()} · count:${entries().length} · opened:${opened()}`}
        </Text>
        <Text testID='history-fixture-provider-state'>
          {`provider-unavailable:${unavailable()}`}
        </Text>
        <Text testID='history-fixture-calls'>{`calls:${calls().join('|')}`}</Text>
        <Text>{`alternate:${alternatePresses()}`}</Text>
        <Text>{`alternate-focused:${alternateFocused()}`}</Text>
        <View class='flex-1' style={{ display: detailFlow() && !active() ? 'none' : 'flex' }}>
          {/* The production composition of the selected target, as the product entry mounts it. */}
          <If when={props.target === 'tv'} else={<DesktopHistory store={ports} />}>
            <TvHistory store={ports} />
          </If>
        </View>
      </View>
    </>
  );
}
