import {
  Button,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
  Switch,
} from 'nsh-longbridge';
import { Text, token, View, signal, fontScale, platform, type JSX } from 'nsh';
import { controlMetrics, radius, space, tvFocusClass } from './foundation';
import { UiText } from './display';
import { textLineHeight, textSize, textWeight } from './typography';
import { SettingsPanels } from './settings-section';
import { useErrorToast } from './error-toast';

const SETTINGS_VALUE_MIN_WIDTH = 200;

/**
 * One setting: the label and its explanation on the start side, the confirmed value or
 * the control that changes it on the end side. The caller owns the value and saving.
 */
export interface SettingsRowProps {
  label: string;
  description?: string;
  value?: string;
  error?: string;
  /** Recovery belongs to the setting's owner; a missing callback leaves the row read-only here. */
  onRetry?: () => void;
  retryLabel?: string;
  /** `card` gives the row its own surface; `divided` keeps the shared list form. */
  variant?: 'divided' | 'card';
  children?: JSX.Element;
  testID?: string;
}

/**
 * @description Two-column setting row. `divided` follows the component board's settings
 * list: bold label, hint underneath, a hairline between rows and the control aligned on
 * the end side. `card` isolates one row when it is not part of a list.
 */
export function SettingsRow(props: SettingsRowProps) {
  const panel = SettingsPanels();
  const toastErrors = useErrorToast(
    () => props.error,
    () => ({ title: props.label }),
  );
  const width = signal(0);
  const stacked = () => width() > 0 && width() < 368 * fontScale();
  const card = () => props.variant === 'card';
  const label = () => ({
    fontSize: textSize('body'),
    lineHeight: textLineHeight('body'),
    fontWeight: textWeight('body'),
    color: token('foreground'),
  });
  const hint = () => ({
    fontSize: textSize('meta'),
    lineHeight: textLineHeight('meta'),
    fontWeight: textWeight('meta'),
    color: token('muted-foreground'),
  });
  return (
    <View
      onLayout={({ bounds }) => {
        if (bounds.size.width > 0) width.set(bounds.size.width);
      }}
      testID={props.testID}
      style={
        card()
          ? {
              gap: space('sm'),
              paddingVertical: space('md'),
              paddingHorizontal: space('md'),
              borderRadius: radius('xl'),
            }
          : {
              gap: space('sm'),
              paddingVertical: space(panel ? 'sm' : 'md'),
              borderBottomColor: panel ? token('divider-subtle') : undefined,
            }
      }
      class={`${card() ? 'bg-card border border-border' : `${panel ? 'border-b' : 'border-b border-border'} last:border-b-0`} ${platform.os === 'android' || platform.os === 'web' ? 'focus-within:bg-surface-hover' : ''}`}
    >
      <View
        style={{ minHeight: controlMetrics().height, gap: space(panel && stacked() ? 'sm' : 'lg') }}
        class={stacked() ? 'flex-col items-stretch' : 'flex-row items-center justify-between'}
      >
        <ItemContent style={{ gap: space(panel ? 'xxs' : 'xs') }}>
          <ItemTitle>
            <Text style={label()}>{props.label}</Text>
          </ItemTitle>
          <If when={props.description}>
            <ItemDescription class="line-clamp-none">
              <Text style={hint()}>{props.description}</Text>
            </ItemDescription>
          </If>
        </ItemContent>
        <ItemActions
          class={`flex-wrap ${stacked() ? '' : 'justify-end'}`}
          style={{
            gap: space('sm'),
            minWidth: panel || stacked() ? undefined : SETTINGS_VALUE_MIN_WIDTH,
          }}
        >
          <If when={props.value}>
            <UiText role={panel ? 'meta' : 'body'} tone="muted">
              {props.value}
            </UiText>
          </If>
          {props.children}
        </ItemActions>
      </View>
      <If when={props.error && (!toastErrors || props.onRetry)}>
        <View class="flex-row flex-wrap items-center" style={{ gap: space('sm') }}>
          <If when={!toastErrors}>
            <Text
              role="alert"
              class="flex-1"
              style={{
                fontSize: textSize('meta'),
                lineHeight: textLineHeight('meta'),
                fontWeight: textWeight('meta'),
                color: token('destructive'),
              }}
            >
              {props.error}
            </Text>
          </If>
          <If when={props.onRetry}>
            <Button
              variant="ghost"
              size="sm"
              class={
                platform.os === 'android' || platform.os === 'web'
                  ? tvFocusClass('action')
                  : undefined
              }
              testID={props.testID ? `${props.testID}-retry` : undefined}
              onPress={() => props.onRetry?.()}
              accessibilityLabel={props.retryLabel ?? '重试'}
            >
              {props.retryLabel ?? '重试'}
            </Button>
          </If>
        </View>
      </If>
    </View>
  );
}

/** A binary setting: the whole row is the switch on TV; the official Switch stays the desktop control. */
export interface SettingsToggleRowProps {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  tv: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  onRetry?: () => void;
  retryLabel?: string;
  /** Row identity, kept for page snapshots and the retry suffix. */
  rowTestID?: string;
  /** The focusable control identity, preserved from the former Switch. */
  testID?: string;
}

export function SettingsToggleRow(props: SettingsToggleRowProps) {
  const panel = SettingsPanels();
  const labelStyle = () => ({
    fontSize: textSize('body'),
    lineHeight: textLineHeight('body'),
    fontWeight: textWeight('body'),
    color: token('foreground'),
  });
  const hintStyle = () => ({
    fontSize: textSize('meta'),
    lineHeight: textLineHeight('meta'),
    fontWeight: textWeight('meta'),
    color: token('muted-foreground'),
  });
  const errorStyle = () => ({
    fontSize: textSize('meta'),
    lineHeight: textLineHeight('meta'),
    fontWeight: textWeight('meta'),
    color: token('destructive'),
  });
  if (!props.tv) {
    return (
      <SettingsRow
        label={props.label}
        description={props.description}
        testID={props.rowTestID}
        error={props.error}
        onRetry={props.onRetry}
        retryLabel={props.retryLabel}
      >
        <Switch
          checked={props.checked}
          disabled={props.disabled}
          onChange={(event) => props.onChange(event.checked)}
          testID={props.testID}
          accessibilityLabel={props.label}
        ></Switch>
      </SettingsRow>
    );
  }
  return (
    <View
      class={`w-full ${panel ? 'border-b last:border-b-0' : ''}`}
      style={panel ? { borderBottomColor: token('divider-subtle') } : undefined}
      testID={props.rowTestID}
    >
      <Button
        variant="ghost"
        class={`w-full ${tvFocusClass('row')} focus:bg-background`}
        labelClass="w-full"
        style={{
          minHeight: controlMetrics().height,
          paddingHorizontal: 0,
          paddingVertical: space(panel ? 'sm' : 'md'),
        }}
        testID={props.testID}
        disabled={props.disabled}
        role="switch"
        accessibilityLabel={props.label}
        accessibilityHint={props.description}
        accessibilityState={{ checked: props.checked }}
        onPress={() => props.onChange(!props.checked)}
      >
        <View class="w-full flex-row items-center justify-between" style={{ gap: space('lg') }}>
          <View class="flex-1 min-w-0" style={{ gap: space(panel ? 'xxs' : 'xs') }}>
            <Text style={labelStyle()}>{props.label}</Text>
            <If when={props.description}>
              <Text style={hintStyle()}>{props.description}</Text>
            </If>
          </View>
          <View
            class="flex-row items-center"
            style={{ gap: space('sm') }}
            accessibilityElementsHidden
          >
            <Switch checked={props.checked} disabled={props.disabled} focusable={false}></Switch>
          </View>
        </View>
      </Button>
      <If when={props.error}>
        <View class="flex-row flex-wrap items-center" style={{ gap: space('sm') }}>
          <Text role="alert" class="flex-1" style={errorStyle()}>
            {props.error}
          </Text>
          <If when={props.onRetry}>
            <Button
              variant="ghost"
              size="sm"
              class={tvFocusClass('action')}
              testID={props.rowTestID ? `${props.rowTestID}-retry` : undefined}
              onPress={() => props.onRetry?.()}
              accessibilityLabel={props.retryLabel ?? '重试'}
            >
              {props.retryLabel ?? '重试'}
            </Button>
          </If>
        </View>
      </If>
    </View>
  );
}
