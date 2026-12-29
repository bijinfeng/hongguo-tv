import { Scroll, type ScrollRef, signal, View, type ViewRef } from 'nsh';
import { Button } from 'nsh-ui';
import { type ProductTarget, UiText } from '../../ui/src/index';
import { DetailExtras as DesktopDetailExtras } from '../src/desktop/DetailExtras';
import { DetailExtras as TvDetailExtras } from '../src/tv/DetailExtras';

import type { Drama, SeriesDetail } from '../../core-client/src/index';

import type { Store } from '../src/store';

const actorFirst = '7007199254740992';
const actorSecond = '7007199254740993';
const dramaFirst = '9007199254740992';
const dramaSecond = '9007199254740993';
const related: Drama[] = Array.from({ length: 12 }, (_, index) => ({
  series_id: index === 0 ? dramaFirst : index === 1 ? dramaSecond : String(5000 + index),
  content_type: '1',
  title: `合成相关作品${index + 1}`,
  cover: '',
  intro: '',
  episode_count: 2,
}));
const detail: SeriesDetail = {
  series_id: '100',
  title: '合成详情',
  cover: '',
  intro: '',
  episodes: [],
  actors: [
    { actor_id: actorFirst, name: '合成演员甲', avatar: '' },
    { actor_id: actorSecond, name: '合成演员乙', avatar: '' },
    { name: '无编号演员', avatar: '' },
  ],
  related,
};
/** Exercises the production component with only its store ports installed.
 * The guard matches createStore's revision rule; routing, transport and native focus are tested separately by the host suite.
 */
export function DetailExtrasStateFixture(props: { target: ProductTarget }) {
  const DetailExtras = props.target === 'tv' ? TvDetailExtras : DesktopDetailExtras;
  const active = signal(true);
  const mounted = signal(true);
  const count = signal(related.length);
  const collection = signal('one');
  const opened = signal('none');
  const opens = signal(0);
  const alternatePresses = signal(0);
  let intent = 0;
  let alternate: ViewRef | undefined;
  let scroll: ScrollRef | undefined;
  let origin: (() => void) | undefined;
  const ports: Pick<
    Store,
    'noteFocusIntent' | 'focusGuard' | 'rememberSource' | 'open' | 'openActor'
  > = {
    noteFocusIntent() {
      intent++;
    },
    focusGuard() {
      const owned = intent;
      return () => owned === intent;
    },
    rememberSource() {},
    openActor(id, _title, restore) {
      opened.set(`actor:${id}`);
      opens.set(opens() + 1);
      origin = restore;
    },
    open(drama, restore) {
      opened.set(`related:${drama.series_id}`);
      opens.set(opens() + 1);
      origin = restore;
    },
  };
  return (
    <>
      <View class='flex-1 bg-background p-8 gap-4'>
        <View class='flex-row flex-wrap gap-3'>
          <Button
            variant='outline'
            testID='extras-state-top'
            onPress={() => scroll?.scrollTo({ y: 0, animated: false })}
            accessibilityLabel='回到顶部'
          >
            {'回到顶部'}
          </Button>
          <Each of={[9, 10, 11]}>
            {(size) => (
              <Button
                variant='outline'
                testID={`extras-state-count-${size()}`}
                onPress={() => count.set(size())}
                accessibilityLabel={`${size()} 条作品`}
              >
                {`${size()} 条作品`}
              </Button>
            )}
          </Each>
          <Button
            variant='outline'
            testID='extras-state-restore'
            onPress={() => {
              alternate?.focus();
              origin?.();
            }}
            accessibilityLabel='恢复来源'
          >
            {'恢复来源'}
          </Button>
          <Button
            variant='outline'
            testID='extras-state-interrupt'
            onPress={() => {
              origin?.();
              ports.noteFocusIntent();
              alternate?.focus();
            }}
            accessibilityLabel='恢复后产生新输入'
          >
            {'恢复后产生新输入'}
          </Button>
          <Button
            variant='outline'
            testID='extras-state-switch'
            onPress={() => {
              collection.set(collection() === 'one' ? 'two' : 'one');
              alternate?.focus();
            }}
            accessibilityLabel='切换集合'
          >
            {'切换集合'}
          </Button>
          <Button
            variant='outline'
            testID='extras-state-unmount'
            onPress={() => {
              mounted.set(false);
              alternate?.focus();
            }}
            accessibilityLabel='移除扩展'
          >
            {'移除扩展'}
          </Button>
          <Button
            variant='outline'
            testID='extras-state-active'
            onPress={() => {
              active.set(!active());
              alternate?.focus();
            }}
            accessibilityLabel='切换活动许可'
          >
            {'切换活动许可'}
          </Button>
          <Button
            variant='outline'
            testID='extras-state-alternate'
            ref={(ref) => {
              alternate = ref;
            }}
            onPress={() => alternatePresses.set(alternatePresses() + 1)}
            accessibilityLabel='另一操作'
          >
            {'另一操作'}
          </Button>
        </View>
        <UiText>{`opened:${opened()} · opens:${opens()} · alternate:${alternatePresses()}`}</UiText>
        <UiText>{`active:${active()} · collection:${collection()} · mounted:${mounted()}`}</UiText>
        <Scroll
          testID='extras-state-scroll'
          ref={(ref) => {
            scroll = ref;
          }}
          class='flex-1 min-h-0'
          contentStyle={{ padding: 8 }}
        >
          <If when={mounted()}>
            <DetailExtras
              detail={{
                ...detail,
                related: related.slice(0, count()),
              }}
              collection={collection()}
              active={active()}
              store={ports as Store}
            />
          </If>
        </Scroll>
      </View>
    </>
  );
}
