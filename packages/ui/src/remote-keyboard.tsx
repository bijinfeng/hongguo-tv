import { CardControl, CardControls } from './card-controls';
import { Button } from 'nsh-longbridge';
import { View } from 'nsh';
import { space, tvFocusClass } from './foundation';

const keys = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890'];

export interface RemoteKeyboardProps {
  value: string;
  onInput: (value: string) => void;
  onSubmit?: () => void;
  columns?: 5 | 6;
  onClear: () => void;
  onBackspace: () => void;
  disabled?: boolean;
  testID?: string;
}

/** Controlled TV keyboard. It edits the caller's query and never owns search state. */
export function RemoteKeyboard(props: RemoteKeyboardProps) {
  const press = (key: string) => {
    if (!props.disabled) props.onInput(`${props.value}${key}`);
  };
  return (
    <View testID={props.testID} class="flex-col" style={{ gap: space('xs') }}>
      <Each of={Array.from({ length: Math.ceil(keys.length / (props.columns ?? 6)) }, (_, i) => i)}>
        {(row) => (
          <CardControls label={`遥控键盘第 ${row() + 1} 行`} gap={space('xxs')}>
            <Each of={Array.from({ length: props.columns ?? 6 }, (_, i) => i)}>
              {(slot) => (
                <View class="flex-1 min-w-0">
                  <If when={keys[row() * (props.columns ?? 6) + slot()]}>
                    {(key) => (
                      <CardControl
                        enabled={() => !props.disabled}
                        render={(control) => (
                          <Button
                            testID={props.testID ? `${props.testID}-${key()}` : undefined}

                            size="md"
                            class={`w-full bg-surface-subtle ${tvFocusClass('key')}`}
                            variant="ghost"
                            disabled={props.disabled}
                            onPress={() => press(key())}
                            accessibilityLabel={key()}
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
                            {key()}
                          </Button>
                        )}
                      />
                    )}
                  </If>
                </View>
              )}
            </Each>
          </CardControls>
        )}
      </Each>
      <CardControls label="遥控键盘操作" gap={space('xs')}>
        <CardControl
          enabled={() => !(props.disabled || !props.value)}
          render={(control) => (
            <Button
              testID={props.testID ? `${props.testID}-backspace` : undefined}

              size="sm"
              class={`bg-surface-subtle ${tvFocusClass('key')}`}
              variant="ghost"
              disabled={props.disabled || !props.value}
              onPress={props.onBackspace}
              accessibilityLabel="删除一个字符"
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
              {'退格'}
            </Button>
          )}
        />
        <CardControl
          enabled={() => !(props.disabled || !props.value)}
          render={(control) => (
            <Button
              testID={props.testID ? `${props.testID}-clear` : undefined}

              size="sm"
              class={`bg-surface-subtle ${tvFocusClass('key')}`}
              variant="ghost"
              disabled={props.disabled || !props.value}
              onPress={props.onClear}
              accessibilityLabel="清空输入"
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
              {'清空'}
            </Button>
          )}
        />
        <If when={props.onSubmit}>
          <CardControl
            enabled={() => !(props.disabled || !props.value.trim())}
            render={(control) => (
              <Button
                testID={props.testID ? `${props.testID}-submit` : undefined}

                size="sm"
                variant="default"
                class={tvFocusClass('action')}
                disabled={props.disabled || !props.value.trim()}
                onPress={() => props.onSubmit?.()}
                accessibilityLabel="提交搜索"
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
                {'提交搜索'}
              </Button>
            )}
          />
        </If>
      </CardControls>
    </View>
  );
}
