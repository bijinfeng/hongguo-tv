import { type InputRef, Button } from 'nsh-longbridge';
import { SourceFocus, SearchInput } from '@hongguo/ui';
import { signal, cleanup, View, Text, type ViewRef } from 'nsh';

/** Isolated public control contract; never imported by production entries. */
export function FocusedRemovalStateFixture() {
  const shown = signal(true);
  const disabled = signal(false);
  const text = signal('');
  const presses = signal(0);
  const handoffs = signal(0);
  const following = signal(0);
  let input: InputRef | undefined;
  let action: ViewRef | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => clearTimeout(timer));
  return (
    <View class="p-10 gap-6 bg-background flex-1">
      <SearchInput
        value={text()}
        onChange={text.set}
        onSubmit={() => input?.blur()}
        inputRef={(ref) => {
          input = ref;
        }}
      />
      <If when={shown()}>
        <SourceFocus
          onRemoved={() =>
            (() => {
              handoffs.update((n) => n + 1);
              input?.focus();
            })?.()
          }
          render={(source) => (
            <Button
              variant="outline"

              testID="removable-action"
              disabled={disabled()}
              ref={(ref) => {
                action = ref;
              }}
              onPress={() => {
                presses.update((n) => n + 1);
                action?.focus();
                timer = setTimeout(() => shown.set(false), 500);
              }}

              accessibilityLabel="追加内容"
              onFocus={() => {
                source.onFocus();
              }}
              onBlur={() => {
                source.onBlur();
              }}
            >
              {'追加内容'}
            </Button>
          )}
        />
      </If>
      <Button
        variant="outline"
        onPress={() => following.update((n) => n + 1)}
        accessibilityLabel="后一个操作"
      >
        {'后一个操作'}
      </Button>
      <Button
        variant="outline"

        onPress={() => {
          shown.set(true);
        }}
        accessibilityLabel="重新显示"
      >
        {'重新显示'}
      </Button>
      <Button
        variant="outline"

        onPress={() => disabled.update((value) => !value)}
        accessibilityLabel="切换禁用"
      >
        {'切换禁用'}
      </Button>
      <Text>presses:{presses()}</Text>
      <Text>handoffs:{handoffs()}</Text>
      <Text>following:{following()}</Text>
    </View>
  );
}
