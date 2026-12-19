import { signal, View, type ViewRef } from 'nsh';
import { Button } from 'nsh-longbridge';
import { UiText } from '../../ui/src/index';
import { PosterCollection } from '../src/tv/PosterCollection';

import type { Drama } from '../../core-client/src/index';

/** Production collection with synthetic rows; only the fixture owns navigation and mutations. */
export function CollectionStateFixture() {
  const rows = signal<Drama[]>(
    Array.from({ length: 48 }, (_, index) => ({
      series_id: String(5000 + index),
      title: `合成作品${5000 + index}`,
      cover: '',
      intro: '',
    })),
  );
  const layout = signal<'grid' | 'shelf'>('shelf');
  const collection = signal('first');
  const width = signal(900);
  const opened = signal('');
  const primaryPresses = signal(0);
  let primary: ViewRef | undefined;
  let restore: (() => void) | undefined;
  let epoch = 0;
  const navigate = () => {
    epoch++;
  };
  const back = () => {
    opened.set('');
    requestAnimationFrame(() => restore?.());
  };
  return (
    <View class='flex-1 bg-background p-6 gap-4'>
      <UiText>{`opened:${opened() || 'none'} · primary:${primaryPresses()}`}</UiText>
      <View class='flex-row flex-wrap gap-2'>
        <Button
          variant='outline'
          testID='collection-primary'
          ref={(ref) => {
            primary = ref;
          }}
          onPress={() => primaryPresses.set(primaryPresses() + 1)}
          accessibilityLabel='集合入口'
        >
          {'集合入口'}
        </Button>
        <Button variant='outline' onPress={() => layout.set('grid')} accessibilityLabel='网格'>
          {'网格'}
        </Button>
        <Button variant='outline' onPress={() => layout.set('shelf')} accessibilityLabel='横向列表'>
          {'横向列表'}
        </Button>
        <Button
          variant='outline'
          onPress={() => collection.set('second')}
          accessibilityLabel='切换集合'
        >
          {'切换集合'}
        </Button>
        <Button variant='outline' onPress={() => width.set(500)} accessibilityLabel='缩窄区域'>
          {'缩窄区域'}
        </Button>
        <Button
          variant='outline'
          onPress={() => rows.set([...rows()].reverse())}
          accessibilityLabel='重排'
        >
          {'重排'}
        </Button>
        <Button
          variant='outline'
          onPress={() => rows.set(rows().filter((row) => row.series_id !== opened()))}
          accessibilityLabel='删除当前作品'
        >
          {'删除当前作品'}
        </Button>
        <Button variant='outline' onPress={() => rows.set([])} accessibilityLabel='清空作品'>
          {'清空作品'}
        </Button>
        <Button
          variant='outline'
          onPress={() =>
            rows.update((all) => [
              ...all,
              ...Array.from({ length: 24 }, (_, index) => ({
                series_id: String(6000 + index),
                title: `合成作品${6000 + index}`,
                cover: '',
                intro: '',
              })),
            ])}
          accessibilityLabel='追加一页'
        >
          {'追加一页'}
        </Button>
      </View>
      <View
        class={opened() ? 'hidden' : 'flex-1 min-h-0'}
        disabled={!!opened()}
        style={{ width: width() }}
      >
        <PosterCollection
          layout={layout()}
          active={!opened()}
          items={rows()}
          collection={`fixture:drama:${collection()}`}
          testID='collection-list'
          label='合成作品'
          selected=''
          caption={() => undefined}
          onNavigate={navigate}
          focusGuard={() => {
            const owned = epoch;
            return () => owned === epoch;
          }}
          onEmptyFocus={() => primary?.focus()}
          onOpen={(drama, source) => {
            restore = source;
            opened.set(drama.series_id);
          }}
        />
      </View>
      <If when={opened()}>
        <Button variant='outline' onPress={back} accessibilityLabel='返回集合'>
          {'返回集合'}
        </Button>
        <Button
          variant='outline'
          onPress={() => {
            opened.set('');
            restore?.();
            navigate();
            primary?.focus();
          }}
          accessibilityLabel='返回但选择入口'
        >
          {'返回但选择入口'}
        </Button>
      </If>
    </View>
  );
}
