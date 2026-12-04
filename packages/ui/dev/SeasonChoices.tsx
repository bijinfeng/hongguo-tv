import { Button } from 'nsh-longbridge';
import { Scroll, View, batch, signal, type ViewRef } from 'nsh';
import { CardControls } from '../src/card-controls';
import { UiText } from '../src/display';
import { SeasonChoice } from '../src/season-choice';

/** Synthetic presentation facts only; no catalog, media or history ownership. */
export function SeasonChoices() {
  const selected = signal('one');
  const requested = signal('none');
  const presses = signal(0);
  const focused = signal('none');
  const accepted = signal(true);
  const multiline = signal(false);
  const measured = signal('none');
  const refs = new Map<string, ViewRef>();
  const rows = new Map<string, ViewRef>();
  const choose = (id: string) => {
    batch(() => {
      requested.set(id);
      presses.set(presses() + 1);
      if (accepted()) selected.set(id);
    });
  };
  const measure = async () => {
    const first = await rows.get('one')?.measure();
    const long = await rows.get('three')?.measure();
    measured.set(
      first && long && long.bounds.size.height > first.bounds.size.height ? 'grows' : 'flat',
    );
  };
  return (
    <>
      <View class="flex-1 bg-background p-8 gap-4">
        <View class="flex-row flex-wrap gap-3">
          <Button
            variant="outline"
            testID="choice-reject"

            onPress={() => accepted.set(false)}
            accessibilityLabel="拒绝选择"
          >
            {'拒绝选择'}
          </Button>
          <Button
            variant="outline"
            testID="choice-accept"

            onPress={() => accepted.set(true)}
            accessibilityLabel="接受选择"
          >
            {'接受选择'}
          </Button>
          <Button
            variant="outline"
            testID="choice-external"

            onPress={() => selected.set('two')}
            accessibilityLabel="外部选择"
          >
            {'外部选择'}
          </Button>
          <Button
            variant="outline"
            testID="choice-reset"

            onPress={() => {
              batch(() => {
                selected.set('one');
                requested.set('none');
                presses.set(0);
                accepted.set(true);
              });
              refs.get('one')?.focus();
            }}
            accessibilityLabel="重置并聚焦"
          >
            {'重置并聚焦'}
          </Button>
          <Button
            variant="outline"
            testID="choice-multiline"

            onPress={() => multiline.set(true)}
            accessibilityLabel="多行状态"
          >
            {'多行状态'}
          </Button>
          <Button
            variant="outline"
            testID="choice-measure"

            onPress={() => {
              void measure();
            }}
            accessibilityLabel="测量内容"
          >
            {'测量内容'}
          </Button>
        </View>
        <UiText>{`choice:selected:${selected()} · requested:${requested()} · presses:${presses()}`}</UiText>
        <UiText>{`choice:focused:${focused()}`}</UiText>
        <UiText>{`choice:geometry:${measured()}`}</UiText>
        <Scroll class="flex-1" testID="choice-preview-scroll">
          <View class="p-2">
            <CardControls label="系列选择示例" class="flex-wrap items-start">
              <Each of={['one', 'two', 'three']}>
                {(id) => (
                  <View ref={(ref) => rows.set(id(), ref)}>
                    <SeasonChoice
                      title={
                        id() === 'one'
                          ? '春山不负第一季'
                          : id() === 'two'
                            ? '春山不负第二季'
                            : '春山不负第三季'
                      }
                      status={
                        id() === 'one'
                          ? '可续播'
                          : id() === 'two'
                            ? '播放中'
                            : multiline()
                              ? '待上线\n此为合成长状态\n用于验证自然高度'
                              : '待上线'
                      }
                      selected={selected() === id()}
                      onPress={() => choose(id())}
                      buttonRef={(ref) => refs.set(id(), ref)}
                      onFocus={() => focused.set(id())}
                      testID={`choice-${id()}`}
                    />
                  </View>
                )}
              </Each>
            </CardControls>
          </View>
        </Scroll>
      </View>
    </>
  );
}
