import { Icon } from 'nsh-icon';
import {
  Button,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemTitle,
  Switch,
} from 'nsh-ui';
import { fontScale, type JSX, signal, Text, token, View } from 'nsh';
import { t } from 'nsh/i18n';
import { border, controlMetrics, space } from '../foundation';
import { UiText } from '../display';
import { textLineHeight, textSize, textWeight } from '../typography';
import { SettingsPanels } from '../settings-section';
import { useErrorToast } from '../error-toast';

const SETTINGS_VALUE_MIN_WIDTH = 200;

function settingsRowHeight() {
  return controlMetrics('md', 'pointer').height;
}

/**
 * One setting: the label and its explanation on the start side, the confirmed value or
 * the control that changes it on the end side. The caller owns the value and saving.
 */
export interface SettingsRowProps {
  label: string;
  /** Optional Lucide glyph before the label, matching the link rows' leading icon. */
  leadingIcon?: string;
  description?: string;
  value?: string;
  error?: string;
  /** Recovery belongs to the setting's owner; a missing callback leaves the row read-only here. */
  onRetry?: () => void;
  retryLabel?: string;
  /** `card` gives the row its own surface; `divided` keeps the shared list form. */
  variant?: 'divided' | 'card';
  /** Let a row with long wrapped copy grow instead of clipping to the TV row height. */
  autoHeight?: boolean;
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
  const rowHeight = settingsRowHeight;
  const iconSize = token('icon-size-md');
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
    <Item
      onLayout={({ bounds }) => {
        if (bounds.size.width > 0) {
          const next = bounds.size.width;
          queueMicrotask(() => width.set(next));
        }
      }}
      testID={props.testID}
      variant={card() ? 'outline' : 'default'}
      size='md'
      class={`rounded-none ${card() ? 'bg-card' : ''}`}
    >
      <View
        class={`flex-1 min-w-0 ${
          stacked() ? 'flex-col items-stretch' : 'flex-row items-center justify-between'
        }`}
        style={{ minHeight: rowHeight(), gap: space(panel && stacked() ? 'sm' : 'lg') }}
      >
        <View
          class={`flex-1 min-w-0 flex-row ${props.description ? 'items-start' : 'items-center'}`}
          style={{
            gap: space('xs'),
            // Item keeps a hairline border; pull an icon row out by it so its glyph and label
            // line up with the SettingsLinkRows above.
            marginLeft: props.leadingIcon ? -border : undefined,
          }}
        >
          <If when={props.leadingIcon}>
            <View
              testID={props.testID ? `${props.testID}-icon` : undefined}
              class='shrink-0 items-center justify-center'
              style={{ minHeight: textLineHeight('body') }}
            >
              <Icon icon={props.leadingIcon!} size={iconSize} class='text-muted-foreground' />
            </View>
          </If>
          <ItemContent>
            <ItemTitle>
              <Text style={label()}>{props.label}</Text>
            </ItemTitle>
            <If when={props.description}>
              <ItemDescription class='line-clamp-none'>
                <Text style={hint()}>{props.description}</Text>
              </ItemDescription>
            </If>
          </ItemContent>
        </View>
        <ItemActions
          class={`flex-wrap items-center justify-end ${stacked() ? 'w-full' : ''}`}
          style={{
            minWidth: panel || stacked() ? undefined : SETTINGS_VALUE_MIN_WIDTH,
            gap: space('xs'),
          }}
        >
          <If when={props.value}>
            <UiText role={panel ? 'meta' : 'body'} tone='muted'>
              {props.value}
            </UiText>
          </If>
          {props.children}
        </ItemActions>
      </View>
      <If when={props.error && (!toastErrors || props.onRetry)}>
        <ItemFooter>
          <If when={!toastErrors}>
            <Text
              role='alert'
              class='flex-1'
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
              variant='ghost'
              size='sm'
              testID={props.testID ? `${props.testID}-retry` : undefined}
              onPress={() => props.onRetry?.()}
              accessibilityLabel={props.retryLabel ?? t('ui.action.retry')}
            >
              {props.retryLabel ?? t('ui.action.retry')}
            </Button>
          </If>
        </ItemFooter>
      </If>
    </Item>
  );
}

/** A binary setting: the whole row is the switch on TV; the official Switch stays the desktop control. */
export interface SettingsToggleRowProps {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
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
