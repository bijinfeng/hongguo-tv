import { cleanup, signal, Text, View } from 'nsh';
import { Button } from 'nsh-ui';
import {
  captureRequest,
  configureTransport,
  type SearchSuggestions,
} from '../../core-client/src/index';
import { createSearchSuggestions } from '../src/search-suggestions';
import type { FocusSource } from '../src/store';
import { createDesktopStore } from '../src/desktop/navigation';
import { suggestionInput, validateSearchInput } from '../src/search-input';

/** Abort-insensitive transport makes late completion guards observable. */
export function SuggestionsStateFixture() {
  const shown = signal(true);
  const events = signal<string[]>([]);
  const pending = new Map<
    number,
    { resolve: (data: SearchSuggestions) => void; reject: () => void }
  >();
  let number = 0;
  let controller: ReturnType<typeof createSearchSuggestions> | undefined;
  const draft = signal('甲');
  const active = signal(true);
  const record = (value: string) => events.update((all) => [...all, value]);
  configureTransport({
    mediaOrigin: 'http://127.0.0.1:18765',
    request(path, abort, body) {
      if (body !== undefined || !path.startsWith('/api/v1/search/suggestions?q=')) {
        throw new Error('Unexpected suggestion request');
      }
      const id = ++number;
      record(`read-${id}-${decodeURIComponent(path.split('q=')[1])}`);
      abort?.addEventListener('abort', () => record(`abort-${id}`));
      return new Promise<SearchSuggestions>((resolve, reject) =>
        pending.set(id, { resolve, reject: () => reject(new Error('合成失败')) })
      );
    },
  });
  const complete = (id: number) =>
    pending
      .get(id)
      ?.resolve({ items: [{ key: 'opaque', kind: 'common_query', name: `建议${id}` }] });
  function Owner() {
    const owned = createSearchSuggestions(captureRequest(), draft, active);
    controller = owned;
    cleanup(() => {
      controller = undefined;
    });
    return (
      <View testID='suggestions-owner'>
        <Text>
          {`items:${
            owned
              .items()
              .map((item) => item.name)
              .join(',')
          }`}
        </Text>
        <Text>{`open:${owned.open()}`}</Text>
        <Text>{`loading:${owned.loading()}`}</Text>
        <Text>{owned.error() ? 'suggestion-error' : 'no-error'}</Text>
      </View>
    );
  }
  return (
    <View class='flex-1 bg-background gap-2'>
      <Button variant='outline' onPress={() => controller?.focus()} accessibilityLabel='聚焦建议'>
        {'聚焦建议'}
      </Button>
      <Button variant='outline' onPress={() => draft.set('乙')} accessibilityLabel='输入乙'>
        {'输入乙'}
      </Button>
      <Button
        variant='outline'
        onPress={() => controller?.composition(true)}
        accessibilityLabel='开始组合'
      >
        {'开始组合'}
      </Button>
      <Button
        variant='outline'
        onPress={() => controller?.composition(false)}
        accessibilityLabel='结束组合'
      >
        {'结束组合'}
      </Button>
      <Button variant='outline' onPress={() => controller?.dismiss()} accessibilityLabel='关闭建议'>
        {'关闭建议'}
      </Button>
      <Button variant='outline' onPress={() => active.set(false)} accessibilityLabel='离开建议'>
        {'离开建议'}
      </Button>
      <Button variant='outline' onPress={() => active.set(true)} accessibilityLabel='返回建议'>
        {'返回建议'}
      </Button>
      <Button variant='outline' onPress={() => controller?.retry()} accessibilityLabel='重试建议'>
        {'重试建议'}
      </Button>
      <Button variant='outline' onPress={() => complete(1)} accessibilityLabel='完成旧建议'>
        {'完成旧建议'}
      </Button>
      <Button variant='outline' onPress={() => complete(number)} accessibilityLabel='完成当前建议'>
        {'完成当前建议'}
      </Button>
      <Button
        variant='outline'
        onPress={() => pending.get(number)?.reject()}
        accessibilityLabel='失败建议'
      >
        {'失败建议'}
      </Button>
      <Button variant='outline' onPress={() => shown.set(false)} accessibilityLabel='移除建议'>
        {'移除建议'}
      </Button>
      <Button
        variant='outline'
        onPress={() => {
          const cases: [string, boolean][] = [
            ['字'.repeat(80), true],
            ['字'.repeat(81), false],
            ['😀'.repeat(50), true],
            ['😀'.repeat(51), false],
            ['甲\u0085乙', false],
            ['\uFEFF', true],
            [' \u2003甲\u2002乙 ', true],
            ['\n甲', false],
          ];
          if (cases.some(([value, valid]) => !!validateSearchInput(value).query !== valid)) {
            throw new Error('Search bounds mismatch');
          }
          if (
            validateSearchInput(' \u2003甲\u2002乙 ').query !== '甲 乙'
            || suggestionInput('\u2003甲\u2003') !== '甲'
            || suggestionInput('字'.repeat(101))
          ) {
            throw new Error('Search whitespace mismatch');
          }
          record('validation-passed');
        }}
        accessibilityLabel='验证输入'
      >
        {'验证输入'}
      </Button>
      <Text>{events().join('|') || 'none'}</Text>
      <If when={shown()}>
        <Owner />
      </If>
    </View>
  );
}

/** Event-turn harness: a newer user intent arrives before the pending return frames. */
export function ReturnFocusStateFixture() {
  const returns = signal(0);
  const shown = signal(true);
  const subscriptions = signal(0);
  let receiveFocus: Parameters<FocusSource>[0] | undefined;
  configureTransport({
    mediaOrigin: 'http://127.0.0.1:18765',
    request: async () => ({
      favorites: [],
      entries: [],
      items: [],
      logged_in: false,
      sync: { state: 'local', pending: 0 },
    }),
  });
  function Owner() {
    const store = createDesktopStore({
      subscribeFocus(receive) {
        receiveFocus = receive;
        subscriptions.update((value) => value + 1);
        return () => {
          receiveFocus = undefined;
          subscriptions.update((value) => value - 1);
        };
      },
    });
    return (
      <View>
        <Button
          variant='outline'
          onPress={() => {
            store.back();
            store.restoreFocus();
            receiveFocus?.(undefined);
          }}
          accessibilityLabel='返回后遥控移动'
        >
          {'返回后遥控移动'}
        </Button>
        <Button
          variant='outline'
          onPress={() => receiveFocus?.('search-input')}
          accessibilityLabel='宿主输入焦点'
        >
          {'宿主输入焦点'}
        </Button>
        <Button
          variant='outline'
          onPress={() => receiveFocus?.(undefined)}
          accessibilityLabel='宿主焦点意图'
        >
          {'宿主焦点意图'}
        </Button>
        <Text>{`host-focus:${store.presentation.hostFocus()}`}</Text>
        <Button
          variant='outline'
          onPress={() =>
            store.open(
              { series_id: '123', title: '来源', cover: '', intro: '' },
              () => returns.update((value) => value + 1),
            )}
          accessibilityLabel='打开来源'
        >
          {'打开来源'}
        </Button>
        <Button
          variant='outline'
          onPress={() => {
            store.back();
            store.restoreFocus();
            store.noteFocusIntent();
          }}
          accessibilityLabel='返回后用户移动'
        >
          {'返回后用户移动'}
        </Button>
        <Button
          variant='outline'
          onPress={() => {
            store.back();
            store.restoreFocus();
          }}
          accessibilityLabel='正常返回来源'
        >
          {'正常返回来源'}
        </Button>
        <Text>{`returns:${returns()}`}</Text>
      </View>
    );
  }
  return (
    <View class='flex-1 bg-background'>
      <Button
        variant='outline'
        onPress={() => shown.set(false)}
        accessibilityLabel='移除焦点所有者'
      >
        {'移除焦点所有者'}
      </Button>
      <Text>{`focus-subscriptions:${subscriptions()}`}</Text>
      <If when={shown()}>
        <Owner />
      </If>
    </View>
  );
}
