import {
  Button,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input as OfficialInput,
  type InputRef,
} from 'nsh-ui';

import { type InputHostProps, View, type ViewStyle } from 'nsh';
import { t } from 'nsh/i18n';
import { type ControlSize, space } from '../foundation';
import { mobileActionStyle } from './control-metrics';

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
  /** The actual native input, for focusing and selection. */
  inputRef?: (ref: InputRef) => void;
  /** Optional surface styling for touch layouts (height, radius, fill). */
  inputStyle?: ViewStyle;
}

/** Direct keyboard/pointer entry; the official input owns editing. */
function InputFrame(props: RemoteTextEntryProps) {
  return (
    <OfficialInput
      ref={(ref) => props.inputRef?.(ref)}
      testID={props.testID}
      style={[mobileActionStyle(props.size), props.inputStyle]}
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
    />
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
              style={mobileActionStyle(props.size)}
              variant='ghost'
              size={props.size}
              disabled={props.disabled}
              testID={props.testID ? `${props.testID}-clear` : undefined}
              onPress={() => (props.onClear ? props.onClear() : props.onChange({ value: '' }))}
              iconOnly={true}
              accessibilityLabel={t('ui.search.clear')}
              icon='x'
            ></Button>
          </If>
          <Button
            style={mobileActionStyle(props.size)}
            size={props.size}
            disabled={props.disabled}
            loading={props.pending}
            testID={props.testID ? `${props.testID}-submit` : undefined}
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
