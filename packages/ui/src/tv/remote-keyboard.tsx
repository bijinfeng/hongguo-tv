import { CardControl, CardControls } from '../card-controls';
import { Button } from 'nsh-ui';
import { View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { space } from '../foundation';
import { tvFocusClass } from './foundation';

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
  firstRef?: (ref: ViewRef) => void;
}

/** Controlled TV keyboard. It edits the caller's query and never owns search state. */
export function RemoteKeyboard(props: RemoteKeyboardProps) {
  const press = (key: string) => {
    if (!props.disabled) props.onInput(`${props.value}${key}`);
  };
  return (
    <View testID={props.testID} class='flex-col' style={{ gap: space('xs') }}>
      <Each of={Array.from({ length: Math.ceil(keys.length / (props.columns ?? 6)) }, (_, i) => i)}>
        {(row) => (
          <CardControls label={t('ui.keyboard.row', { row: row() + 1 })} gap={space('xxs')}>
            <Each of={Array.from({ length: props.columns ?? 6 }, (_, i) => i)}>
              {(slot) => (
                <View class='flex-1 min-w-0'>
                  <If when={keys[row() * (props.columns ?? 6) + slot()]}>
                    {(key) => (
                      <CardControl
                        enabled={() => !props.disabled}
                        render={(control) => (
                          <Button
                            testID={props.testID ? `${props.testID}-${key()}` : undefined}
                            size='md'
                            class={`w-full bg-surface-subtle ${tvFocusClass('key')}`}
                            variant='ghost'
                            disabled={props.disabled}
                            onPress={() => press(key())}
                            accessibilityLabel={key()}
                            ref={(controlNode) => {
                              control.ref(controlNode);
                              if (row() === 0 && slot() === 0) props.firstRef?.(controlNode);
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
      <CardControls label={t('ui.keyboard.actions')} gap={space('xs')}>
        <CardControl
          enabled={() => !(props.disabled || !props.value)}
          render={(control) => (
            <Button
              testID={props.testID ? `${props.testID}-backspace` : undefined}
              size='sm'
              class={`bg-surface-subtle ${tvFocusClass('key')}`}
              variant='ghost'
              disabled={props.disabled || !props.value}
              onPress={props.onBackspace}
              accessibilityLabel={t('ui.keyboard.backspaceLabel')}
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
              {t('ui.keyboard.backspace')}
            </Button>
          )}
        />
        <CardControl
          enabled={() => !(props.disabled || !props.value)}
          render={(control) => (
            <Button
              testID={props.testID ? `${props.testID}-clear` : undefined}
              size='sm'
              class={`bg-surface-subtle ${tvFocusClass('key')}`}
              variant='ghost'
              disabled={props.disabled || !props.value}
              onPress={props.onClear}
              accessibilityLabel={t('ui.keyboard.clearInput')}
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
              {t('ui.action.clear')}
            </Button>
          )}
        />
        <If when={props.onSubmit}>
          <CardControl
            enabled={() => !(props.disabled || !props.value.trim())}
            render={(control) => (
              <Button
                testID={props.testID ? `${props.testID}-submit` : undefined}
                size='sm'
                variant='default'
                class={tvFocusClass('primary')}
                disabled={props.disabled || !props.value.trim()}
                onPress={() => props.onSubmit?.()}
                accessibilityLabel={t('ui.keyboard.submit')}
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
                {t('ui.keyboard.submit')}
              </Button>
            )}
          />
        </If>
      </CardControls>
    </View>
  );
}
