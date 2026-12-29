import { tvFocusClass } from './foundation';
import {
  Button,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input as OfficialInput,
  type InputRef,
} from 'nsh-ui';

import {
  cleanup,
  effect,
  type InputHostProps,
  keymap,
  signal,
  View,
  type ViewRef,
  type ViewStyle,
} from 'nsh';
import { t } from 'nsh/i18n';
import { type ControlSize, space } from '../foundation';

/** A controlled text field. Input changes belong to the caller, including during composition. */
export interface RemoteTextEntryProps {
  /** The field's accessible name; Field provides the visible label. */
  label: string;
  /** Current text, owned by the caller. */
  value: string;
  /** Reports the requested text before the caller updates value. */
  onChange: (event: { value: string }) => void;
  /** Explicit submission; never inferred from input length. */
  onSubmit?: () => void;
  /** Empty-text hint, not the field's accessible name. */
  placeholder?: string;
  /**
   * `direct` edits in place. `confirm` keeps the field as one focus stop: confirm opens
   * editing, and return leaves editing without discarding the draft.
   */
  activation?: 'direct' | 'confirm';
  /** Allows selection and copying without edits. */
  readonly?: boolean;
  /** Blocks interaction without erasing the current text. */
  disabled?: boolean;
  /** Indicates rejected content; describe the problem with description. */
  invalid?: boolean;
  /** Description or error read after the name. */
  description?: string;
  /** Appropriate native keyboard for this field. */
  keyboardType?: InputHostProps['keyboardType'];
  /** Native maximum character count, when the protocol defines one. */
  maxLength?: number;
  /** Autofill purpose, such as a one-time code. */
  autoComplete?: InputHostProps['autoComplete'];
  /** Native autocorrection; codes, signatures and manifests turn it off. */
  autoCorrect?: InputHostProps['autoCorrect'];
  /** Composition lifecycle is forwarded without transforming the text. */
  onCompositionChange?: InputHostProps['onCompositionChange'];
  /** Stable automation identifier. */
  testID?: string;
  /** Control density; the frame, text and trailing action share one tier. */
  size?: ControlSize;
  /** The actual native input, for focusing and selection once the editor exists. */
  inputRef?: (ref: InputRef) => void;
  /** The actual confirm-mode activation Button while the editor is closed. */
  activationRef?: (ref: ViewRef) => void;
  /** Optional surface styling for touch layouts (height, radius, fill). */
  inputStyle?: ViewStyle;
}

/** TV entry is a product action; the editing field keeps official behavior. */
function InputFrame(props: RemoteTextEntryProps) {
  const editing = signal(false);
  let input: InputRef | undefined;
  let source: ViewRef | undefined;
  let frame = 0;
  const confirm = () => props.activation !== 'direct' && !props.readonly;
  const restore = () => {
    editing.set(false);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => source?.focus());
  };
  cleanup(() => cancelAnimationFrame(frame));
  effect(() => {
    if (!confirm() || !editing()) return;
    // TV returns from editing, so this outranks the field's own Escape (closing the dialog):
    // overFocused puts it ahead of the views' bindings, which is the only place it can win.
    const unbind = keymap.bind('escape', restore, { when: 'always', overFocused: true });
    cleanup(unbind);
  });
  const describeValue = () =>
    t('ui.field.valueLabel', {
      label: props.label,
      value: props.value || props.placeholder || t('ui.field.empty'),
    });
  return (
    <If
      when={!confirm() || editing()}
      else={
        <Button
          variant='outline'
          size={props.size}
          disabled={props.disabled}
          class={tvFocusClass('action')}
          testID={props.testID ? `${props.testID}-activate` : undefined}
          ref={(ref) => {
            source = ref;
            props.activationRef?.(ref);
          }}
          onPress={() => {
            editing.set(true);
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => input?.focus());
          }}
          accessibilityLabel={describeValue()}
        >
          {(props.value || props.placeholder || props.label) ?? describeValue()}
        </Button>
      }
    >
      <OfficialInput
        ref={(ref) => {
          input = ref;
          props.inputRef?.(ref);
        }}
        testID={props.testID}
        class={tvFocusClass('input')}
        style={props.inputStyle}
        accessibilityLabel={props.label}
        accessibilityDescription={props.description}
        value={props.value}
        onChange={props.onChange}
        onSubmit={() => props.onSubmit?.()}
        placeholder={props.placeholder}
        readonly={props.readonly}
        disabled={props.disabled}
        invalid={props.invalid}
        size={props.size}
        keyboardType={props.keyboardType}
        maxLength={props.maxLength}
        autoComplete={props.autoComplete}
        autoCorrect={props.autoCorrect}
        onCompositionChange={props.onCompositionChange}
        onBlur={() => {
          if (confirm()) editing.set(false);
        }}
      />
    </If>
  );
}

export function RemoteTextEntry(props: RemoteTextEntryProps) {
  return <InputFrame {...props} />;
}

/** Search composition; the caller owns query, clearing, submitting and pending state. */
export interface SearchFieldProps extends RemoteTextEntryProps {
  /** Blocks repeat submission while retaining the input. */
  pending?: boolean;
  /** Field-level error, kept next to the input. */
  error?: string;
  /** Clears the query; defaults to a normal onChange request for empty text. */
  onClear?: () => void;
}

/** Search actions compose around the unchanged official field. */
export function SearchField(props: SearchFieldProps) {
  return (
    <View accessibilityState={{ busy: !!props.pending }}>
      <Field invalid={!!props.error}>
        <FieldLabel>{props.label}</FieldLabel>
        <View class='flex-row items-start' style={{ gap: space('xs') }}>
          <View class='flex-1 min-w-0'>
            <InputFrame
              {...props}
              invalid={!!props.error || props.invalid}
              onSubmit={() => {
                if (!props.pending) props.onSubmit?.();
              }}
            />
          </View>
          <If when={!!props.value && !props.readonly}>
            <Button
              variant='ghost'
              size={props.size}
              disabled={props.disabled}
              testID={props.testID ? `${props.testID}-clear` : undefined}
              class={tvFocusClass('icon')}
              onPress={() => (props.onClear ? props.onClear() : props.onChange({ value: '' }))}
              iconOnly={true}
              accessibilityLabel={t('ui.search.clear')}
              icon='x'
            ></Button>
          </If>
          <Button
            size={props.size}
            disabled={props.disabled}
            loading={props.pending}
            testID={props.testID ? `${props.testID}-submit` : undefined}
            class={tvFocusClass('primary')}
            onPress={() => props.onSubmit?.()}
            accessibilityLabel={t('ui.search.submit')}
          >
            {t('ui.search.submit')}
          </Button>
        </View>
        <If when={props.error}>
          <FieldError>{props.error}</FieldError>
        </If>
        <If when={props.description && !props.error}>
          <FieldDescription>{props.description}</FieldDescription>
        </If>
      </Field>
    </View>
  );
}
