import { Icon } from 'nsh-icon';
import {
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Progress,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  ThemeScope,
  ToggleGroup,
  ToggleGroupItem,
} from 'nsh-ui';
import { type JSX, Scroll, View, type ViewStyle } from 'nsh';
import { CardRoot } from '../card-controls';
import {
  MOBILE_ICON,
  MOBILE_PILL,
  MOBILE_RADIUS,
  mobileCardStyle,
  mobileColor,
  mobileGlassTier,
  mobileHapticSelection,
} from './foundation';
import { MobileButton, MobileChip } from './button';
import { MobileText } from './text';

export interface MobileChipOption {
  value: string;
  label: string;
  testID?: string;
  disabled?: boolean;
}

const PILL_SCOPE = { 'button-round-radius': MOBILE_PILL } as const;

const CHIP_SCOPE = {
  'toggle-radius': MOBILE_PILL,
  'toggle-foreground': mobileColor('foreground'),
  'toggle-outline': mobileColor('card'),
  'toggle-outline-border': mobileColor('border'),
  'toggle-outline-hover': mobileColor('secondary'),
  'toggle-outline-hover-foreground': mobileColor('foreground'),
  'toggle-pressed': mobileColor('foreground'),
  'toggle-pressed-foreground': mobileColor('background'),
  'toggle-pressed-border': mobileColor('foreground'),
};

/**
 * A single-select row/wrap of choice pills (genre filters, episode ranges, sheet filters).
 * Ink fill marks the chosen chip, matching the approved mobile design.
 */
export function MobileChoiceChips(props: {
  options: readonly MobileChipOption[];
  value: string;
  onChange: (value: string) => void;
  accessibilityLabel: string;
  tone?: 'ink' | 'accent';
  /** One horizontal scrolling row (genre chips) instead of wrapping lines. */
  singleRow?: boolean;
  /** Let a single row scroll edge-to-edge across the page's 20pt side padding. */
  bleed?: boolean;
  testID?: string;
  class?: string;
}) {
  const chips = () => (
    <Each of={props.options} key={(option) => option.value}>
      {(option) => (
        <MobileChip
          label={option().label}
          selected={option().value === props.value}
          disabled={option().disabled}
          tone={props.tone}
          testID={option().testID}
          onPress={() => {
            if (option().disabled || option().value === props.value) return;
            mobileHapticSelection();
            props.onChange(option().value);
          }}
        />
      )}
    </Each>
  );
  return (
    <View
      role='group'
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      class={props.class}
    >
      <If
        when={props.singleRow === true}
        else={
          <View class='flex-row flex-wrap' style={{ gap: 8 }}>
            {chips()}
          </View>
        }
      >
        <Scroll
          horizontal
          style={props.bleed ? { marginLeft: -20, marginRight: -20 } : undefined}
          contentStyle={{
            flexDirection: 'row',
            gap: 8,
            paddingLeft: props.bleed ? 20 : 0,
            paddingRight: props.bleed ? 20 : 0,
          }}
        >
          {chips()}
        </Scroll>
      </If>
    </View>
  );
}

/** Settings segmented control (appearance, bottom-bar style): pill on a quiet track. */
export function MobileSegmented(props: {
  options: readonly MobileChipOption[];
  value: string;
  onChange: (value: string) => void;
  accessibilityLabel: string;
  tone?: 'page' | 'cinema';
  testID?: string;
}) {
  const cinema = () => props.tone === 'cinema';
  return (
    <ThemeScope
      tokens={cinema()
        ? {
          'toggle-radius': 10,
          'toggle-foreground': 'rgba(255,255,255,0.72)',
          'toggle-outline': 'transparent',
          'toggle-outline-border': 'transparent',
          'toggle-outline-hover': 'rgba(255,255,255,0.12)',
          'toggle-outline-hover-foreground': '#FFFFFF',
          'toggle-pressed': 'rgba(255,255,255,0.22)',
          'toggle-pressed-foreground': '#FFFFFF',
          'toggle-pressed-border': 'rgba(255,255,255,0.22)',
        }
        : {
          'toggle-radius': 10,
          'toggle-foreground': mobileColor('muted-foreground'),
          'toggle-outline': mobileColor('cinema-transparent'),
          'toggle-outline-border': mobileColor('cinema-transparent'),
          'toggle-outline-hover': mobileColor('surface-hover'),
          'toggle-outline-hover-foreground': mobileColor('foreground'),
          'toggle-pressed': mobileColor('mobile-segment-selected'),
          'toggle-pressed-foreground': mobileColor('foreground'),
          'toggle-pressed-border': mobileColor('mobile-segment-selected'),
        }}
    >
      <ToggleGroup
        variant='outline'
        size='sm'
        spacing={0}
        value={[props.value]}
        onChange={({ value }) => {
          const next = value[0];
          if (!next || next === props.value) return;
          mobileHapticSelection();
          props.onChange(next);
        }}
        accessibilityLabel={props.accessibilityLabel}
        testID={props.testID}
        class='w-full'
        style={{
          backgroundColor: cinema() ? 'rgba(255,255,255,0.10)' : mobileColor('secondary'),
          borderRadius: 13,
          padding: 3,
        }}
      >
        <Each of={props.options} key={(option) => option.value}>
          {(option) => (
            <ToggleGroupItem
              value={option().value}
              testID={option().testID}
              disabled={option().disabled}
              class='flex-1'
              style={{ height: 44, paddingHorizontal: 4, borderRadius: 10 }}
              labelStyle={{ fontSize: 13, lineHeight: 18, fontWeight: 600 }}
            >
              {option().label}
            </ToggleGroupItem>
          )}
        </Each>
      </ToggleGroup>
    </ThemeScope>
  );
}

export interface MobileTabItem {
  value: string;
  label: string;
  count?: string;
  testID?: string;
}

/** Underlined section tabs (home channels, library categories); the content stays caller-owned. */
export function MobileSectionTabs(props: {
  items: readonly MobileTabItem[];
  value: string;
  onChange: (value: string) => void;
  accessibilityLabel: string;
  testID?: string;
  /** How tabs that don't fit are reached: horizontal scroll or a More menu. */
  overflow?: 'scroll' | 'menu' | 'visible';
  class?: string;
}) {
  return (
    <ThemeScope
      tokens={{
        'tabs-line-indicator': mobileColor('primary'),
        'tabs-line-selected': mobileColor('primary'),
        'tabs-line-selected-foreground': mobileColor('foreground'),
        'tabs-line-border': mobileColor('border'),
        'tabs-trigger-foreground': mobileColor('muted-foreground'),
        'tabs-trigger-font-weight': 500,
        'tabs-trigger-selected-font-weight': 700,
      }}
    >
      <Tabs
        value={props.value}
        onChange={({ value }) => {
          if (value === props.value) return;
          mobileHapticSelection();
          props.onChange(value);
        }}
        testID={props.testID}
        class={props.class}
      >
        <TabsList
          variant='line'
          size='md'
          accessibilityLabel={props.accessibilityLabel}
          overflow={props.overflow ?? 'scroll'}
        >
          <Each of={props.items} key={(item) => item.value}>
            {(item) => (
              <TabsTrigger
                value={item().value}
                count={item().count}
                textValue={item().label}
                testID={item().testID}
                labelStyle={{ fontSize: 15, lineHeight: 21 }}
              >
                {item().label}
              </TabsTrigger>
            )}
          </Each>
        </TabsList>
      </Tabs>
    </ThemeScope>
  );
}

/** A thin viewing-progress rail: accent fill on a neutral track, or the cinema pairing on media. */
export function MobileProgressBar(props: {
  value: number;
  accessibilityLabel?: string;
  testID?: string;
  height?: number;
  tone?: 'page' | 'cinema';
}) {
  const height = () => props.height ?? 3;
  const cinema = () => props.tone === 'cinema';
  return (
    <Progress
      value={Math.max(0, Math.min(100, props.value))}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      class='w-full'
      trackStyle={{
        height: height(),
        borderRadius: MOBILE_PILL,
        backgroundColor: cinema()
          ? mobileColor('mobile-player-glass-border')
          : mobileColor('surface-strong'),
      }}
      indicatorStyle={{
        borderRadius: MOBILE_PILL,
        backgroundColor: cinema() ? mobileColor('mobile-player-accent') : mobileColor('primary'),
      }}
    />
  );
}

/** The mobile switch, styled with the same crimson accent as the primary action. */
export function MobileSwitch(props: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  accessibilityLabel: string;
  disabled?: boolean;
  tone?: 'page' | 'cinema';
  testID?: string;
}) {
  return (
    <ThemeScope
      tokens={props.tone === 'cinema'
        ? {
          switch: 'rgba(255,255,255,0.22)',
          'switch-checked': mobileColor('primary'),
          'switch-thumb': '#FFFFFF',
          'switch-checked-thumb': '#FFFFFF',
          'switch-thumb-size-md': 24,
          'switch-radius': MOBILE_PILL,
        }
        : {
          switch: mobileColor('input'),
          'switch-checked': mobileColor('primary'),
          'switch-thumb': mobileColor('primary-foreground'),
          'switch-checked-thumb': mobileColor('primary-foreground'),
          'switch-thumb-size-md': 24,
          'switch-radius': MOBILE_PILL,
        }}
    >
      <Switch
        checked={props.checked}
        disabled={props.disabled}
        size='md'
        testID={props.testID}
        accessibilityLabel={props.accessibilityLabel}
        onChange={({ checked }) => {
          mobileHapticSelection();
          props.onChange(checked);
        }}
      />
    </ThemeScope>
  );
}

export function MobileSwitchRow(props: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  divided?: boolean;
  disabled?: boolean;
  tone?: 'page' | 'cinema';
  testID?: string;
}) {
  const cinema = () => props.tone === 'cinema';
  return (
    <View
      class='flex-row items-center justify-between'
      style={{
        minHeight: 52,
        paddingHorizontal: cinema() ? 2 : 14,
        paddingVertical: 12,
        gap: 12,
        borderTopWidth: props.divided ? 1 : 0,
        borderColor: cinema() ? 'rgba(255,255,255,0.12)' : mobileColor('border'),
      }}
    >
      <View class='flex-1 min-w-0' style={{ gap: 1 }}>
        <MobileText role='body' weight='semibold' tone={cinema() ? 'onMedia' : undefined}>
          {props.label}
        </MobileText>
        <If when={!!props.description}>
          <MobileText role='caption' tone={cinema() ? 'onMediaMuted' : 'muted'}>
            {props.description}
          </MobileText>
        </If>
      </View>
      <MobileSwitch
        checked={props.checked}
        onChange={props.onChange}
        disabled={props.disabled}
        tone={props.tone}
        testID={props.testID}
        accessibilityLabel={props.label}
      />
    </View>
  );
}

/** Opaque grouped surface for settings and menu rows; content inside stays opaque. */
export function MobileCardGroup(
  props: { children?: JSX.Element; testID?: string; class?: string; style?: ViewStyle },
) {
  return (
    <View
      testID={props.testID}
      class={`overflow-hidden ${props.class ?? ''}`}
      style={[mobileCardStyle({ radius: MOBILE_RADIUS.card }), props.style]}
    >
      {props.children}
    </View>
  );
}

/** A label + description row with a trailing value or control; pressable when `onPress` is set. */
export function MobileSettingRow(props: {
  label: string;
  description?: string;
  trailing?: JSX.Element;
  value?: string;
  onPress?: () => void;
  divided?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const rowStyle = () => ({
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: props.divided ? 1 : 0,
    borderColor: mobileColor('border'),
  });
  const content = (
    <View class='flex-1 min-w-0' style={{ gap: 1 }}>
      <MobileText role='body' weight='semibold'>{props.label}</MobileText>
      <If when={!!props.description}>
        <MobileText role='caption' tone='muted'>{props.description}</MobileText>
      </If>
    </View>
  );
  const trailing = (
    <View
      class='flex-row items-center justify-end'
      style={{ gap: 6, minWidth: 0, maxWidth: '58%' }}
    >
      <If when={props.value !== undefined}>
        <MobileText role='meta' tone='muted' lines={2} align='end'>{props.value}</MobileText>
      </If>
      {props.trailing}
    </View>
  );
  if (props.onPress) {
    return (
      <CardRoot
        testID={props.testID}
        accessibilityLabel={props.accessibilityLabel ?? props.label}
        onPress={props.onPress}
        class='w-full active:opacity-85'
      >
        <View class='w-full flex-row items-center justify-between' style={rowStyle()}>
          {content}
          {trailing}
        </View>
      </CardRoot>
    );
  }
  return (
    <View
      testID={props.testID}
      class='w-full flex-row items-center justify-between'
      style={rowStyle()}
    >
      {content}
      {trailing}
    </View>
  );
}

/** A compact vertical pill action (icon over label), e.g. detail's favorite/follow buttons. */
export function MobileActButton(props: {
  icon: string;
  label: string;
  selected?: boolean;
  disabled?: boolean;
  loading?: boolean;
  /** Horizontal, full-width pill for the stacked enlarged-text detail layout. */
  wide?: boolean;
  /** Hide the visible label while keeping it available to accessibility. */
  iconOnly?: boolean;
  onPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const wide = () => props.wide === true;
  const iconOnly = () => props.iconOnly === true && !wide();
  return (
    <ThemeScope
      tokens={{
        'button-round-radius': MOBILE_PILL,
        'button-secondary': mobileColor(props.selected ? 'accent' : 'secondary'),
        'button-secondary-foreground': mobileColor(
          props.selected ? 'accent-foreground' : 'foreground',
        ),
        'button-secondary-hover': mobileColor(
          props.selected ? 'mobile-accent-soft-2' : 'surface-hover',
        ),
      }}
    >
      <Button
        variant='secondary'
        size='md'
        shape='round'
        disabled={props.disabled}
        loading={props.loading}
        selected={props.selected}
        testID={props.testID}
        accessibilityLabel={props.accessibilityLabel ?? props.label}
        onPress={props.onPress}
        style={wide()
          ? {
            width: '100%',
            height: 44,
            paddingHorizontal: 12,
            paddingVertical: 0,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }
          : {
            width: iconOnly() ? 50 : 54,
            height: 50,
            paddingHorizontal: 0,
            paddingVertical: 0,
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1,
          }}
      >
        <Icon
          icon={props.icon}
          size={MOBILE_ICON.md}
          class={props.selected ? 'text-accent-foreground' : 'text-foreground'}
        />
        <If when={!iconOnly()}>
          <MobileText
            role={wide() ? 'meta' : 'caption'}
            tone={props.selected ? 'accent' : (wide() ? 'ink' : 'muted')}
            weight={props.selected || wide() ? 'semibold' : 'regular'}
          >
            {props.label}
          </MobileText>
        </If>
      </Button>
    </ThemeScope>
  );
}

/** One episode target in the detail/player grid. */
export function MobileEpisodeButton(props: {
  index: number;
  label: string;
  selected?: boolean;
  disabled?: boolean;
  testID?: string;
  onPress: () => void;
}) {
  return (
    <ThemeScope
      tokens={{
        'button-radius': MOBILE_RADIUS.episode,
        'button-selected-border-width': 0,
      }}
    >
      <Button
        variant={props.selected ? 'default' : 'secondary'}
        size='md'
        testID={props.testID}
        disabled={props.disabled}
        selected={props.selected}
        accessibilityLabel={props.label}
        onPress={props.onPress}
        style={{ paddingHorizontal: 0, height: 44 }}
        labelStyle={{
          fontSize: 13.5,
          lineHeight: 18,
          fontWeight: props.selected ? 700 : 500,
          fontVariant: ['tabular-nums'],
        }}
      >
        {String(props.index)}
      </Button>
    </ThemeScope>
  );
}

/** Empty state built from the official Empty parts. */
export function MobileEmpty(props: {
  icon: string;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  actionTestID?: string;
  /** Landscape rail pages give the empty state the remaining viewport height. */
  minHeight?: number;
  testID?: string;
}) {
  return (
    <Empty
      testID={props.testID}
      class='flex-1'
      style={props.minHeight ? { minHeight: props.minHeight, justifyContent: 'center' } : undefined}
    >
      <EmptyHeader>
        <EmptyMedia variant='icon'>
          <Icon icon={props.icon} size={28} />
        </EmptyMedia>
        <EmptyTitle>{props.title}</EmptyTitle>
        <If when={!!props.description}>
          <EmptyDescription>{props.description}</EmptyDescription>
        </If>
      </EmptyHeader>
      <If when={!!props.actionLabel}>
        <EmptyContent>
          <MobileButton
            label={props.actionLabel!}
            onPress={() => props.onAction?.()}
            size='lg'
            testID={props.actionTestID}
          />
        </EmptyContent>
      </If>
    </Empty>
  );
}

/** A small floating icon control used in the cinema control layer. */
export function MobilePlayerGlassButton(props: {
  icon: string;
  label: string;
  onPress: () => void;
  testID?: string;
  selected?: boolean;
}) {
  return (
    <ThemeScope
      tokens={{
        ...CHIP_SCOPE,
        ...PILL_SCOPE,
        'button-outline': mobileGlassTier() === 'system'
          ? 'transparent'
          : mobileColor(
            mobileGlassTier() === 'opaque'
              ? 'cinema-control'
              : 'mobile-player-glass-tint',
          ),
        'button-outline-foreground': mobileColor('cinema-foreground'),
        'button-outline-border': mobileGlassTier() === 'system'
          ? 'transparent'
          : mobileColor(
            mobileGlassTier() === 'opaque'
              ? 'cinema-active'
              : 'mobile-player-glass-border',
          ),
        'button-outline-hover': mobileColor('mobile-player-glass-hi'),
        'button-outline-hover-foreground': mobileColor('cinema-foreground'),
      }}
    >
      <Button
        variant='outline'
        size='md'
        shape='round'
        iconOnly
        selected={props.selected}
        testID={props.testID}
        accessibilityLabel={props.label}
        onPress={props.onPress}
        class='shrink-0'
        hitSlop={4}
        style={{
          width: 44,
          height: 44,
          paddingHorizontal: 0,
          paddingVertical: 0,
          ...(mobileGlassTier() === 'opaque'
            ? {}
            : { backdropFilter: 'blur(24px) saturate(1.75)' }),
          ...(mobileGlassTier() === 'system'
            ? {
              glassEffect: 'regular interactive' as const,
              glassTintColor: mobileColor('mobile-player-glass-tint-color'),
            }
            : {
              boxShadow: [
                { x: 0, y: 8, blur: 22, color: mobileColor('mobile-player-glass-shadow-soft') },
                { x: 0, y: 1, blur: 0, inset: true, color: mobileColor('mobile-player-glass-rim') },
              ],
            }),
        }}
      >
        <Icon icon={props.icon} size={MOBILE_ICON.lg} />
      </Button>
    </ThemeScope>
  );
}
