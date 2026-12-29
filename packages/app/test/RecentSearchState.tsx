import { cleanup, signal, Text, View } from 'nsh';
import { Button } from 'nsh-ui';
import { configureTransport, type SearchHistoryChange } from '../../core-client/src/index';
import type { Store } from '../src/store';
import { createDesktopStore } from '../src/desktop/navigation';

/** Deliberately ignores cancellation to exercise mounted keyword ownership. */
export function RecentSearchStateFixture() {
  const events = signal<string[]>([]);
  const shown = signal(true);
  let store: Store | undefined;
  let finishRead: (() => void) | undefined;
  let finishWrite: ((fail?: boolean) => void) | undefined;
  let items = ['原关键词'];
  const record = (value: string) => events.update((all) => [...all, value]);
  configureTransport({
    mediaOrigin: 'http://127.0.0.1:18765',
    request(path, abort, body) {
      if (path === '/api/v1/search/history') {
        if (body === undefined) {
          record('read');
          abort?.addEventListener('abort', () => record('read-cancelled'));
          const snapshot = items.slice();
          return new Promise((resolve) => {
            finishRead = () => resolve({ items: snapshot });
          });
        }
        const action = body as SearchHistoryChange;
        record(action.action === 'add' ? `add-${action.query}` : 'clear');
        return new Promise((resolve, reject) => {
          finishWrite = (fail) => {
            if (fail) {
              reject(new Error('合成关键词写入失败'));
              return;
            }
            items = action.action === 'clear'
              ? []
              : [action.query, ...items.filter((s) => s !== action.query)].slice(0, 10);
            resolve({ items: items.slice() });
          };
        });
      }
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
  function Owner() {
    const owned = createDesktopStore();
    store = owned;
    cleanup(() => {
      store = undefined;
    });
    return (
      <View testID='recent-owner'>
        <Text>{`items:${owned.recent.items().join(',')}`}</Text>
        <Text>{`pending:${owned.recent.saving()}`}</Text>
        <Text>{owned.recent.error() || 'no-error'}</Text>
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
        onPress={() => {
          store?.setSearchDraft('查询一');
          store?.submit();
        }}
        accessibilityLabel='查询一'
      >
        {'查询一'}
      </Button>
      <Button
        variant='outline'
        onPress={() => {
          store?.setSearchDraft('查询二');
          store?.submit();
        }}
        accessibilityLabel='查询二'
      >
        {'查询二'}
      </Button>
      <Button
        variant='outline'
        onPress={() => {
          void store?.recent.clear();
        }}
        accessibilityLabel='清空关键词'
      >
        {'清空关键词'}
      </Button>
      <Button
        variant='outline'
        onPress={() => {
          void store?.recent.retry();
        }}
        accessibilityLabel='重试关键词'
      >
        {'重试关键词'}
      </Button>
      <Button
        variant='outline'
        onPress={() => {
          const done = finishRead;
          finishRead = undefined;
          done?.();
        }}
        accessibilityLabel='完成读取'
      >
        {'完成读取'}
      </Button>
      <Button
        variant='outline'
        onPress={() => {
          const done = finishWrite;
          finishWrite = undefined;
          done?.();
        }}
        accessibilityLabel='完成写入'
      >
        {'完成写入'}
      </Button>
      <Button
        variant='outline'
        onPress={() => {
          const done = finishWrite;
          finishWrite = undefined;
          done?.(true);
        }}
        accessibilityLabel='失败写入'
      >
        {'失败写入'}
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
        accessibilityLabel='替换关键词宿主'
      >
        {'替换关键词宿主'}
      </Button>
      <Button
        variant='outline'
        onPress={() => {
          void store?.shutdown().then(() => record('drained'));
        }}
        accessibilityLabel='排空关键词'
      >
        {'排空关键词'}
      </Button>
      <Button variant='outline' onPress={() => shown.set(false)} accessibilityLabel='移除关键词'>
        {'移除关键词'}
      </Button>
      <Text>{events().join('|') || 'none'}</Text>
      <If when={shown()}>{() => <Owner />}</If>
    </View>
  );
}
