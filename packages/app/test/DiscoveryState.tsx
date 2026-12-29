import { cleanup, signal, Text, View } from 'nsh';
import { Button } from 'nsh-ui';
import { configureTransport, type SearchDiscovery } from '../../core-client/src/index';
import type { Store } from '../src/store';
import { createDesktopStore } from '../src/desktop/navigation';

/** Deliberately ignores abort to verify the resource's ownership boundary. */
export function DiscoveryStateFixture() {
  const shown = signal(true);
  const events = signal<string[]>([]);
  const pending = new Map<
    number,
    { resolve: (data: SearchDiscovery) => void; reject: () => void }
  >();
  let store: Store | undefined;
  let number = 0;
  const record = (event: string) => events.update((all) => [...all, event]);
  configureTransport({
    mediaOrigin: 'http://127.0.0.1:18765',
    request(path, abort, body) {
      if (path === '/api/v1/search/discovery') {
        if (body !== undefined) throw new Error('Discovery must be read-only');
        const id = ++number;
        record(`read-${id}`);
        abort?.addEventListener('abort', () => record(`abort-${id}`));
        return new Promise<SearchDiscovery>((resolve, reject) =>
          pending.set(id, { resolve, reject: () => reject(new Error('合成发现失败')) })
        );
      }
      if (path === '/api/v1/search/history') return Promise.resolve({ items: [] });
      if (path.startsWith('/api/v1/search?')) {
        return Promise.resolve({ items: [], has_more: false });
      }
      return Promise.resolve({
        favorites: [],
        entries: [],
        logged_in: false,
        sync: { state: 'local', pending: 0 },
      });
    },
  });
  const complete = (id: number, empty = false) => {
    pending.get(id)?.resolve({
      guesses: empty
        ? []
        : [{ series_id: '', title: `建议${id}`, query: `建议${id}`, cover: '', intro: '' }],
      boards: [],
    });
    pending.delete(id);
  };
  function Owner() {
    const owned = createDesktopStore();
    store = owned;
    cleanup(() => {
      store = undefined;
    });
    return (
      <View testID='discovery-owner'>
        <Text>
          {`data:${
            owned
              .discoveryData()
              ?.guesses.map((item) => item.title)
              .join(',') ?? 'none'
          }`}
        </Text>
        <Text>{`state:${owned.discovery.state()}`}</Text>
        <Text>{owned.discovery.error() ? 'discovery-error' : 'no-discovery-error'}</Text>
      </View>
    );
  }
  return (
    <View class='flex-1 bg-background gap-2'>
      <Button
        variant='outline'
        onPress={() => store?.navigate('search')}
        accessibilityLabel='进入发现'
      >
        {'进入发现'}
      </Button>
      <Button
        variant='outline'
        onPress={() => store?.navigate('home')}
        accessibilityLabel='离开发现'
      >
        {'离开发现'}
      </Button>
      <Button
        variant='outline'
        onPress={() => {
          store?.setSearchDraft('本地搜索词');
          store?.submit();
        }}
        accessibilityLabel='提交关键词'
      >
        {'提交关键词'}
      </Button>
      <Button variant='outline' onPress={() => store?.clearQuery()} accessibilityLabel='清除关键词'>
        {'清除关键词'}
      </Button>
      <Button
        variant='outline'
        onPress={() => store?.discovery.refetch()}
        accessibilityLabel='刷新发现'
      >
        {'刷新发现'}
      </Button>
      <Button variant='outline' onPress={() => complete(1)} accessibilityLabel='完成旧发现'>
        {'完成旧发现'}
      </Button>
      <Button variant='outline' onPress={() => complete(number)} accessibilityLabel='完成最新发现'>
        {'完成最新发现'}
      </Button>
      <Button variant='outline' onPress={() => complete(number, true)} accessibilityLabel='空发现'>
        {'空发现'}
      </Button>
      <Button
        variant='outline'
        onPress={() => pending.get(number)?.reject()}
        accessibilityLabel='失败发现'
      >
        {'失败发现'}
      </Button>
      <Button variant='outline' onPress={() => shown.set(false)} accessibilityLabel='移除发现'>
        {'移除发现'}
      </Button>
      <Text>{events().join('|')}</Text>
      <If when={shown()}>
        <Owner />
      </If>
    </View>
  );
}
