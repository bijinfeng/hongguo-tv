import { Button } from 'nsh-ui';
import { CardControl, CardControls, CardRoot } from '../../ui/src/index';
import {
  FilterChoices as DesktopFilterChoices,
  PosterCard as DesktopPosterCard,
} from '../../ui/src/desktop';
import { FilterChoices as TvFilterChoices, PosterCard as TvPosterCard } from '../../ui/src/tv';
import { keymap, signal, Text, View, type ViewRef } from 'nsh';

interface FixtureProps {
  target?: 'desktop' | 'tv';
}

/** Exercises the shared card group's public focus and disposal contract with real target cards. */
export function CardControlsStateFixture(props: FixtureProps = {}) {
  const shown = signal(true);
  const ids = signal(['1', '2', '3']);
  const events = signal<string[]>([]);
  const refs = new Map<string, ViewRef>();
  let after: ViewRef | undefined;
  const record = (value: string) => events.update((all) => [...all, value]);
  return (
    <View class='flex-1 bg-background gap-3 p-4'>
      <Button variant='outline' onPress={() => record('before')} accessibilityLabel='前一个控件'>
        {'前一个控件'}
      </Button>
      <If when={shown()}>
        <CardControls label='测试卡片'>
          <Each of={ids()} key={(id) => id}>
            {(id) => (
              <If
                when={props.target === 'tv'}
                else={
                  <DesktopPosterCard
                    buttonRef={(ref) => refs.set(id(), ref)}
                    testID={`card-${id()}`}
                    title={`卡片${id()}`}
                    onPress={() => record(id())}
                  />
                }
              >
                <TvPosterCard
                  buttonRef={(ref) => refs.set(id(), ref)}
                  testID={`card-${id()}`}
                  title={`卡片${id()}`}
                  onPress={() => record(id())}
                />
              </If>
            )}
          </Each>
        </CardControls>
      </If>
      <Button
        variant='outline'
        ref={(ref) => (after = ref)}
        onPress={() => record('after')}
        accessibilityLabel='后一个控件'
      >
        {'后一个控件'}
      </Button>
      <Button
        variant='outline'
        onPress={() => refs.get('2')?.focus()}
        accessibilityLabel='聚焦第二张'
      >
        {'聚焦第二张'}
      </Button>
      <Button variant='outline' onPress={() => ids.set(['1', '3'])} accessibilityLabel='移除第二张'>
        {'移除第二张'}
      </Button>
      <Button
        variant='outline'
        onPress={() => refs.get('3')?.focus()}
        accessibilityLabel='聚焦第三张'
      >
        {'聚焦第三张'}
      </Button>
      <Button
        variant='outline'
        onPress={() => {
          shown.set(false);
          after?.focus();
        }}
        accessibilityLabel='移除卡片组'
      >
        {'移除卡片组'}
      </Button>
      <Text>{`events:${events().join(',')}`}</Text>
    </View>
  );
}

/** Source groups must follow rendered order, identities and enabled state. */
export function SourceControlsStateFixture(props: FixtureProps = {}) {
  const disabled = signal(false);
  const event = signal('none');
  const choices = signal(['a', 'b', 'c']);
  const value = signal('');
  let last: ViewRef | undefined;
  let restore: (() => void) | undefined;
  const disable = () => {
    event.set('disabled');
    disabled.set(true);
  };
  keymap.bind('ctrl+d', disable);
  return (
    <View class='flex-1 bg-background p-4 gap-4'>
      <CardControls label='来源命令'>
        <CardControl
          enabled={() => true}
          render={(control) => (
            <Button
              variant='outline'
              testID='command-a'
              onPress={() => event.set('a')}
              accessibilityLabel='命令A'
              ref={(controlNode) => {
                control.ref(controlNode);
              }}
              onFocus={() => {
                control.onFocus();
              }}
              onBlur={() => {
                control.onBlur();
              }}
            >
              {'命令A'}
            </Button>
          )}
        />
        <CardRoot testID='passive-card' accessibilityLabel='只读说明'>
          <Text>只读说明</Text>
        </CardRoot>
        <CardControl
          enabled={() => false}
          render={(control) => (
            <Button
              variant='outline'
              disabled
              onPress={() => event.set('b')}
              accessibilityLabel='禁用命令B'
              ref={(controlNode) => {
                control.ref(controlNode);
              }}
              onFocus={() => {
                control.onFocus();
              }}
              onBlur={() => {
                control.onBlur();
              }}
            >
              {'禁用命令B'}
            </Button>
          )}
        />
        <CardControl
          enabled={() => !disabled()}
          render={(control) => (
            <Button
              variant='outline'
              testID='command-c'
              disabled={disabled()}
              onPress={() => event.set('c')}
              accessibilityLabel='命令C'
              ref={(controlNode) => {
                control.ref(controlNode);
                ((ref) => {
                  last = ref;
                })(controlNode);
              }}
              onFocus={() => {
                control.onFocus();
              }}
              onBlur={() => {
                control.onBlur();
              }}
            >
              {'命令C'}
            </Button>
          )}
        />
      </CardControls>
      <Button variant='outline' onPress={() => last?.focus()} accessibilityLabel='聚焦命令C'>
        {'聚焦命令C'}
      </Button>
      <Button variant='outline' onPress={disable} accessibilityLabel='禁用当前命令'>
        {'禁用当前命令'}
      </Button>
      <Button variant='outline' onPress={() => disabled.set(false)} accessibilityLabel='启用命令C'>
        {'启用命令C'}
      </Button>
      <If
        when={props.target === 'tv'}
        else={
          <DesktopFilterChoices
            label='题材'
            testID='source-topic'
            active
            value={value()}
            items={choices().map((id) => ({ value: id, title: `题材${id}` }))}
            onChange={(id) => {
              value.set(id);
              event.set(id);
            }}
            onSource={(source) => {
              restore = source;
            }}
          />
        }
      >
        <TvFilterChoices
          label='题材'
          testID='source-topic'
          active
          value={value()}
          items={choices().map((id) => ({ value: id, title: `题材${id}` }))}
          onChange={(id) => {
            value.set(id);
            event.set(id);
          }}
          onSource={(source) => {
            restore = source;
          }}
        />
      </If>
      <Button
        variant='outline'
        onPress={() => choices.set(['c', 'a', 'b'])}
        accessibilityLabel='重排题材'
      >
        {'重排题材'}
      </Button>
      <Button
        variant='outline'
        onPress={() => choices.set(['b', 'a'])}
        accessibilityLabel='收缩题材'
      >
        {'收缩题材'}
      </Button>
      <Button variant='outline' onPress={() => restore?.()} accessibilityLabel='恢复题材来源'>
        {'恢复题材来源'}
      </Button>
      <Text>{`event:${event()}`}</Text>
    </View>
  );
}
