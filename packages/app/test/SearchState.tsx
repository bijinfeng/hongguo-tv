import { cleanup, signal, Text, View } from 'nsh';
import { Button } from 'nsh-ui';
import { configureTransport } from '../../core-client/src/index';
import type { Store } from '../src/store';
import { createDesktopStore } from '../src/desktop/navigation';
import { DesktopPresentationContext } from '../src/desktop/presentation';
import { Search } from '../src/desktop/Search';
import { SearchForm } from '../src/desktop/SearchForm';

/** Explicit synthetic transport ignores abort so lifetime guards are exercised independently. */
export function SearchStateFixture(props: { focus?: boolean } = {}) {
  const events = signal<string[]>([]);
  const shown = signal(true);
  const record = (value: string) => events.update((all) => [...all, value]);
  let store: Store | undefined;
  let finish: (() => void) | undefined;
  const timers: ReturnType<typeof setTimeout>[] = [];
  cleanup(() => timers.forEach(clearTimeout));
  // Schedule before focusing the real footer: command controls must not blur it at completion.
  const drive = (action: () => void) => {
    if (!props.focus) return action();
    timers.push(
      setTimeout(() => {
        const done = finish;
        action();
        done?.();
        finish = undefined;
      }, 1000),
    );
  };
  configureTransport({
    mediaOrigin: 'http://127.0.0.1:18765',
    request(path, abort) {
      const url = new URL(path, 'http://127.0.0.1:18765');
      if (url.pathname !== '/api/v1/search') {
        return Promise.resolve({
          favorites: [],
          entries: [],
          logged_in: false,
          sync: { state: 'local', pending: 0 },
        });
      }
      const term = url.searchParams.get('q');
      const cursor = url.searchParams.get('cursor');
      record(`request-${term}-${cursor ?? 'first'}`);
      const drama = {
        series_id: term === '新查询' ? '200' : '100',
        title: term,
        intro: '',
        cover: '',
      };
      if (!cursor) {
        return Promise.resolve({
          items: [drama],
          source: 'app',
          has_more: true,
          next_offset: 1,
          cursor: 'synthetic-next',
        });
      }
      abort?.addEventListener('abort', () => record('cancelled'));
      return new Promise((resolve) => {
        finish = () =>
          resolve({
            items: [{ ...drama, series_id: '999' }],
            source: 'app',
            has_more: false,
            next_offset: 2,
          });
      });
    },
  });
  function Owner() {
    const owned = createDesktopStore();
    store = owned;
    if (props.focus) {
      const focus = owned.focusSearchInput;
      owned.focusSearchInput = () => {
        record('focus-handoff');
        focus();
      };
    }
    cleanup(() => {
      store = undefined;
    });
    return (
      <DesktopPresentationContext.Provider value={owned.presentation}>
        <View class='flex-1'>
          <If when={props.focus}>
            <SearchForm store={owned} />
            <If when={owned.activePage('search')}>
              <Search store={owned} />
            </If>
          </If>
          <Text testID='search-state'>
            {owned
              .catalog()
              ?.items.map((item) => item.series_id)
              .join(',') || 'empty'}
          </Text>
        </View>
      </DesktopPresentationContext.Provider>
    );
  }
  return (
    <View class='flex-1 bg-background gap-3'>
      <Button
        variant='outline'
        onPress={() => {
          store?.setSearchDraft('旧查询');
          store?.submit();
        }}
        accessibilityLabel='搜索旧查询'
      >
        {'搜索旧查询'}
      </Button>
      <Button
        variant='outline'
        onPress={() => {
          void store?.loadMore();
          void store?.loadMore();
        }}
        accessibilityLabel='追加两次'
      >
        {'追加两次'}
      </Button>
      <Button
        variant='outline'
        onPress={() =>
          drive(() => {
            store?.setSearchDraft('新查询');
            store?.submit();
          })}
        accessibilityLabel='搜索新查询'
      >
        {'搜索新查询'}
      </Button>
      <Button
        variant='outline'
        onPress={() => drive(() => store?.navigate('home'))}
        accessibilityLabel='离开查询'
      >
        {'离开查询'}
      </Button>
      <Button
        variant='outline'
        onPress={() => drive(() => store?.results.refetch())}
        accessibilityLabel='刷新查询'
      >
        {'刷新查询'}
      </Button>
      <Button
        variant='outline'
        onPress={() =>
          configureTransport({
            mediaOrigin: 'http://127.0.0.1:18766',
            request: async () => {
              record('foreign');
              return {};
            },
          })}
        accessibilityLabel='替换宿主'
      >
        {'替换宿主'}
      </Button>
      <Button
        variant='outline'
        onPress={() =>
          drive(() => {
            if (!props.focus) {
              finish?.();
              finish = undefined;
            }
          })}
        accessibilityLabel='完成旧页'
      >
        {'完成旧页'}
      </Button>
      <Button
        variant='outline'
        onPress={() => drive(() => shown.set(false))}
        accessibilityLabel='移除查询'
      >
        {'移除查询'}
      </Button>
      <Text>{events().join('|') || 'none'}</Text>
      <If when={shown()}>{() => <Owner />}</If>
    </View>
  );
}

/** Real Search ownership for focus guards; controls above it only drive the test. */
export function SearchFocusStateFixture() {
  return <SearchStateFixture focus />;
}
