import { Icon } from 'nsh-icon';
import { Search } from 'nsh-icon-lucide';
import { Button, ThemeScope, Toggle } from 'nsh-ui';
import { Text, View, type ViewProps } from 'nsh';
import {
  MOBILE_ICON,
  MOBILE_PILL,
  MOBILE_RADIUS,
  mobileColor,
  mobileGlassTier,
} from './foundation';
import { MobileText } from './text';

export type MobileButtonVariant =
  | 'accent'
  | 'soft'
  | 'cream'
  | 'glass'
  | 'outline'
  | 'ghost';

export type MobileButtonSize = 'lg' | 'md' | 'sm';

const BUTTON_SIZE = {
  lg: { ui: 'lg' as const, font: 16, line: 22, icon: MOBILE_ICON.lg, height: 48 },
  md: { ui: 'md' as const, font: 15, line: 21, icon: MOBILE_ICON.md, height: 44 },
  sm: { ui: 'sm' as const, font: 13, line: 18, icon: MOBILE_ICON.sm, height: 44 },
};

const PILL = { 'button-round-radius': MOBILE_PILL };
const GLASS_BACKDROP = 'blur(16px) saturate(160%)';

function buttonTokens(variant: MobileButtonVariant) {
  switch (variant) {
    case 'soft':
      return {
        ...PILL,
        'button-secondary': mobileColor('accent'),
        'button-secondary-foreground': mobileColor('accent-foreground'),
        'button-secondary-hover': mobileColor('mobile-accent-soft-2'),
      };
    case 'cream':
      return {
        ...PILL,
        'button-secondary': mobileColor('primary-foreground'),
        'button-secondary-foreground': mobileColor('mobile-media-ink'),
        'button-secondary-hover': mobileColor('primary-foreground'),
      };
    case 'glass': {
      const tier = mobileGlassTier();
      const system = tier === 'system';
      const opaque = tier === 'opaque';
      return {
        ...PILL,
        'button-outline': system
          ? 'transparent'
          : mobileColor(opaque ? 'cinema-control' : 'mobile-player-glass-tint'),
        'button-outline-foreground': mobileColor('cinema-foreground'),
        'button-outline-border': system
          ? 'transparent'
          : mobileColor(opaque ? 'cinema-active' : 'mobile-player-glass-border'),
        'button-outline-hover': mobileColor(opaque ? 'cinema-active' : 'mobile-player-glass-hi'),
        'button-outline-hover-foreground': mobileColor('cinema-foreground'),
      };
    }
    default:
      return PILL;
  }
}

function uiButtonVariant(variant: MobileButtonVariant) {
  if (variant === 'accent') return 'default' as const;
  if (variant === 'soft' || variant === 'cream') return 'secondary' as const;
  if (variant === 'glass' || variant === 'outline') return 'outline' as const;
  return 'ghost' as const;
}

/**
 * The mobile action button: pill shape, accent by default, with soft/cream/glass/outline/ghost
 * variants. The official Button owns presses, loading, disabled, focus and accessibility; the
 * product composition selects its pill shape and neutral variant colors through tokens.
 */
export function MobileButton(props: {
  label: string;
  onPress: () => void;
  variant?: MobileButtonVariant;
  size?: MobileButtonSize;
  icon?: string;
  iconEnd?: string;
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  class?: string;
  style?: ViewProps['style'];
}) {
  const variant = () => props.variant ?? 'accent';
  const sizeSpec = () => BUTTON_SIZE[props.size ?? 'md'];
  return (
    <ThemeScope tokens={buttonTokens(variant())}>
      <Button
        variant={uiButtonVariant(variant())}
        size={sizeSpec().ui}
        shape='round'
        disabled={props.disabled}
        loading={props.loading}
        testID={props.testID}
        accessibilityLabel={props.accessibilityLabel ?? props.label}
        onPress={props.onPress}
        class={props.class}
        hitSlop={4}
        style={[
          { height: sizeSpec().height },
          variant() === 'glass' && mobileGlassTier() !== 'opaque'
            ? {
              backdropFilter: GLASS_BACKDROP,
              ...(mobileGlassTier() === 'system'
                ? {
                  glassEffect: 'regular interactive' as const,
                  glassTintColor: mobileColor('mobile-player-glass-tint-color'),
                }
                : {
                  boxShadow: [{
                    x: 0,
                    y: 8,
                    blur: 20,
                    color: mobileColor('mobile-player-glass-shadow-soft'),
                  }],
                }),
            }
            : undefined,
          props.style,
        ]}
        labelStyle={{
          fontSize: sizeSpec().font,
          lineHeight: sizeSpec().line,
          fontWeight: 600,
        }}
      >
        <If when={!!props.icon}>
          <Icon icon={props.icon!} size={sizeSpec().icon} />
        </If>
        {props.label}
        <If when={!!props.iconEnd}>
          <Icon icon={props.iconEnd!} size={MOBILE_ICON.sm} />
        </If>
      </Button>
    </ThemeScope>
  );
}

export type MobileIconButtonVariant = 'plain' | 'soft' | 'cream' | 'glass' | 'accent';

function iconButtonTokens(variant: MobileIconButtonVariant) {
  switch (variant) {
    case 'soft':
      return {
        ...PILL,
        'button-outline': mobileColor('card'),
        'button-outline-foreground': mobileColor('foreground'),
        'button-outline-border': mobileColor('border'),
        'button-outline-hover': mobileColor('secondary'),
      };
    case 'glass':
      return buttonTokens('glass');
    case 'cream':
      return buttonTokens('cream');
    case 'accent':
      return {
        ...PILL,
        'button-outline': mobileColor('accent'),
        'button-outline-foreground': mobileColor('accent-foreground'),
        'button-outline-border': mobileColor('accent'),
        'button-outline-hover': mobileColor('mobile-accent-soft-2'),
        'button-outline-hover-foreground': mobileColor('accent-foreground'),
      };
    default:
      return PILL;
  }
}

/** Circular 44/48 icon action; the label is always the accessible name. */
export function MobileIconButton(props: {
  icon: string;
  label: string;
  onPress: () => void;
  variant?: MobileIconButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  /** Keeps a compact visual while hitSlop preserves the 44pt touch target. */
  compact?: boolean;
  disabled?: boolean;
  testID?: string;
  class?: string;
  badge?: number;
}) {
  const variant = () => props.variant ?? 'plain';
  const size = () => props.size ?? 'md';
  const side = () => props.compact ? 36 : size() === 'lg' ? 48 : 44;
  const uiVariant = () => {
    if (variant() === 'plain') return 'ghost' as const;
    if (variant() === 'cream') return 'secondary' as const;
    return 'outline' as const;
  };
  const iconSize = () =>
    size() === 'sm' ? MOBILE_ICON.sm : size() === 'lg' ? MOBILE_ICON.xl : MOBILE_ICON.lg;
  const control = (
    <ThemeScope tokens={iconButtonTokens(variant())}>
      <Button
        variant={uiVariant()}
        size={size()}
        shape='round'
        iconOnly
        disabled={props.disabled}
        testID={props.testID}
        class={props.class}
        accessibilityLabel={props.badge
          ? `${props.label} (${props.badge})`
          : props.label}
        hitSlop={props.compact ? 6 : 4}
        onPress={props.onPress}
        style={[
          variant() === 'glass' && mobileGlassTier() !== 'opaque'
            ? {
              backdropFilter: GLASS_BACKDROP,
              ...(mobileGlassTier() === 'system'
                ? {
                  glassEffect: 'regular interactive' as const,
                  glassTintColor: mobileColor('mobile-player-glass-tint-color'),
                }
                : {
                  boxShadow: [{
                    x: 0,
                    y: 8,
                    blur: 20,
                    color: mobileColor('mobile-player-glass-shadow-soft'),
                  }],
                }),
            }
            : undefined,
          { width: side(), height: side(), paddingHorizontal: 0, paddingVertical: 0 },
        ]}
      >
        <Icon icon={props.icon} size={iconSize()} />
      </Button>
    </ThemeScope>
  );
  return (
    <View class='relative'>
      {control}
      <If when={props.badge}>
        <View
          class='absolute items-center justify-center'
          style={{
            top: -1,
            right: -1,
            minWidth: 20,
            height: 20,
            paddingHorizontal: 4,
            borderRadius: MOBILE_PILL,
            borderWidth: 2,
            borderColor: mobileColor('background'),
            backgroundColor: mobileColor('primary'),
            pointerEvents: 'none',
          }}
        >
          <Text
            style={{
              color: mobileColor('primary-foreground'),
              fontSize: 12,
              lineHeight: 16,
              fontWeight: 700,
            }}
          >
            {String(props.badge ?? 0)}
          </Text>
        </View>
      </If>
    </View>
  );
}

/** A single selectable pill (genre chips, filter choices); ink fill when selected. */
export function MobileChip(props: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  tone?: 'ink' | 'accent';
  testID?: string;
}) {
  const accent = () => props.tone === 'accent';
  return (
    <ThemeScope
      tokens={accent()
        ? {
          'toggle-radius': MOBILE_PILL,
          'toggle-foreground': mobileColor('muted-foreground'),
          'toggle-outline': mobileColor('secondary'),
          'toggle-outline-border': mobileColor('cinema-transparent'),
          'toggle-outline-hover': mobileColor('secondary'),
          'toggle-outline-hover-foreground': mobileColor('foreground'),
          'toggle-pressed': mobileColor('accent'),
          'toggle-pressed-foreground': mobileColor('accent-foreground'),
          'toggle-pressed-border': mobileColor('accent'),
        }
        : {
          'toggle-radius': MOBILE_PILL,
          'toggle-foreground': mobileColor('foreground'),
          'toggle-outline': mobileColor('card'),
          'toggle-outline-border': mobileColor('border'),
          'toggle-outline-hover': mobileColor('secondary'),
          'toggle-outline-hover-foreground': mobileColor('foreground'),
          'toggle-pressed': mobileColor('foreground'),
          'toggle-pressed-foreground': mobileColor('background'),
          'toggle-pressed-border': mobileColor('foreground'),
        }}
    >
      <Toggle
        variant='outline'
        size='sm'
        pressed={!!props.selected}
        disabled={props.disabled}
        testID={props.testID}
        accessibilityLabel={props.label}
        hitSlop={4}
        style={{ height: 40, paddingHorizontal: 16 }}
        onChange={() => props.onPress?.()}
        labelStyle={{
          fontSize: 13,
          lineHeight: 18,
          fontWeight: props.selected ? 600 : 500,
        }}
      >
        {props.label}
      </Toggle>
    </ThemeScope>
  );
}

/** Press-to-search bar: a button shaped like a quiet rounded field. */
export function MobileSearchPill(props: {
  placeholder: string;
  onPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
  compact?: boolean;
  /** Quiet home entry: softer field geometry without changing the search action. */
  quiet?: boolean;
}) {
  return (
    <ThemeScope
      tokens={{
        ...PILL,
        'button-ghost-hover': mobileColor('secondary'),
        'button-ghost-hover-foreground': mobileColor('foreground'),
      }}
    >
      <Button
        variant='ghost'
        size='lg'
        shape='round'
        testID={props.testID}
        accessibilityLabel={props.accessibilityLabel ?? props.placeholder}
        onPress={props.onPress}
        class='w-full'
        hitSlop={4}
        style={{
          height: props.quiet ? 44 : props.compact ? 44 : 48,
          paddingHorizontal: props.quiet ? 12 : props.compact ? 14 : 16,
          gap: props.quiet ? 8 : 10,
          justifyContent: 'flex-start',
          borderRadius: props.quiet ? MOBILE_RADIUS.field : MOBILE_PILL,
          borderCurve: props.quiet ? 'continuous' : 'circular',
          backgroundColor: mobileColor(props.quiet ? 'surface-subtle' : 'secondary'),
          borderWidth: 1,
          borderColor: mobileColor(props.quiet ? 'divider-subtle' : 'border'),
        }}
      >
        <Icon icon={Search} size={MOBILE_ICON.md} class='text-muted-foreground' />
        <MobileText role={props.quiet ? 'meta' : 'body'} tone='muted'>
          {props.placeholder}
        </MobileText>
      </Button>
    </ThemeScope>
  );
}

/** Quiet text action ("管理", "展开", "取消"); still an official Button underneath. */
export function MobileTextButton(props: {
  label: string;
  onPress: () => void;
  tone?: 'accent' | 'ink' | 'muted';
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  expanded?: boolean;
}) {
  const tone = () => props.tone ?? 'accent';
  return (
    <ThemeScope
      tokens={{
        ...PILL,
        'button-ghost-foreground': tone() === 'accent'
          ? mobileColor('accent-foreground')
          : tone() === 'muted'
          ? mobileColor('muted-foreground')
          : mobileColor('foreground'),
        'button-ghost-hover': mobileColor('accent'),
        'button-ghost-hover-foreground': mobileColor('accent-foreground'),
      }}
    >
      <Button
        variant='ghost'
        size='sm'
        shape='round'
        disabled={props.disabled}
        expandable={props.expanded !== undefined}
        expanded={props.expanded}
        testID={props.testID}
        accessibilityLabel={props.accessibilityLabel ?? props.label}
        hitSlop={4}
        onPress={props.onPress}
        style={{ paddingHorizontal: 10, paddingVertical: 0, height: 40 }}
        labelStyle={{
          fontSize: 13,
          lineHeight: 18,
          fontWeight: 600,
        }}
      >
        {props.label}
      </Button>
    </ThemeScope>
  );
}
