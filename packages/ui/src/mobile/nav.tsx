import { Icon } from 'nsh-icon';
import { Button, ThemeScope } from 'nsh-ui';
import { PanResponder, signal, Text, View, type ViewStyle } from 'nsh';
import {
  effectiveNavStyle,
  MOBILE_NAV,
  MOBILE_PILL,
  mobileColor,
  mobileGlassStyle,
  mobileHapticSelection,
  type MobileNavStyle,
  mobileNumber,
} from './foundation';
import { safeFrameInsets } from '../safe-frame';

export interface MobileNavItem {
  value: string;
  label: string;
  icon: string;
  testID?: string;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Compact floating bottom navigation: a glass base with a restrained moving selection line.
 * Tapping switches immediately; horizontal dragging previews the next tab and snap-switches on
 * release with a selection haptic. Glass degrades to classic when the host has no blur support.
 */
export function MobileNavBar(props: {
  items: readonly MobileNavItem[];
  value: string;
  onChange: (value: string) => void;
  accessibilityLabel: string;
  style?: MobileNavStyle;
  testID?: string;
  itemTestID?: (value: string) => string;
  class?: string;
}) {
  const width = signal(0);
  const drag = signal<number | null>(null);
  const dragging = signal(false);
  const navStyle = () => effectiveNavStyle(props.style ?? 'glass');
  const index = () => Math.max(0, props.items.findIndex((item) => item.value === props.value));
  const itemWidth = () => {
    const count = props.items.length;
    return width() > 0 && count > 0 ? (width() - MOBILE_NAV.padding * 2) / count : 0;
  };
  const position = () => drag() ?? index();
  let startIndex = 0;
  let moved = false;

  const responder = PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_event, gesture) =>
      Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.3,
    onPanResponderGrant: () => {
      startIndex = index();
      moved = false;
    },
    onPanResponderMove: (_event, gesture) => {
      const item = itemWidth();
      if (item <= 0) return;
      if (!moved && Math.abs(gesture.dx) < 6) return;
      moved = true;
      dragging.set(true);
      drag.set(clamp(startIndex + gesture.dx / item, 0, Math.max(0, props.items.length - 1)));
    },
    onPanResponderRelease: (_event, gesture) => {
      const item = itemWidth();
      const wasDragging = moved;
      const target = wasDragging && item > 0
        ? clamp(Math.round(startIndex + gesture.dx / item), 0, Math.max(0, props.items.length - 1))
        : startIndex;
      drag.set(null);
      dragging.set(false);
      if (!wasDragging) return;
      const next = props.items[target];
      if (next && next.value !== props.value) {
        mobileHapticSelection();
        props.onChange(next.value);
      }
    },
    onPanResponderTerminate: () => {
      drag.set(null);
      dragging.set(false);
    },
    onPanResponderTerminationRequest: () => false,
  });

  const capsuleStyle = (): ViewStyle => {
    if (navStyle() === 'classic') {
      return {
        borderRadius: MOBILE_PILL,
        backgroundColor: mobileColor('card'),
        borderWidth: 1,
        borderColor: mobileColor('border'),
        boxShadow: [
          { x: 0, y: 10, blur: 26, spread: -12, color: mobileColor('mobile-card-shadow') },
          { x: 0, y: 1, blur: 2, color: mobileColor('mobile-card-shadow-soft') },
        ],
      };
    }
    return mobileGlassStyle({ radius: MOBILE_PILL, interactive: true });
  };

  return (
    <View
      testID={props.testID}
      role='tablist'
      accessibilityLabel={props.accessibilityLabel}
      class={`w-full ${props.class ?? ''}`}
      style={{ maxWidth: mobileNumber('mobile-nav-max-width') }}
      onLayout={({ bounds }) => {
        if (bounds.size.width > 0) width.set(bounds.size.width);
      }}
      {...responder.panHandlers}
    >
      <View
        class='relative w-full flex-row items-stretch'
        style={[
          {
            height: mobileNumber('mobile-nav-height'),
            padding: MOBILE_NAV.padding,
            borderRadius: MOBILE_PILL,
          },
          capsuleStyle(),
        ]}
      >
        <Each of={props.items} key={(item) => item.value}>
          {(item) => {
            const selected = () => item().value === props.value;
            const itemIndex = () =>
              props.items.findIndex((candidate) => candidate.value === item().value);
            const active = () =>
              dragging()
                ? Math.round(position()) === itemIndex()
                : selected();
            return (
              <ThemeScope
                tokens={{
                  'button-ghost-hover': mobileColor('cinema-transparent'),
                  'button-ghost-hover-foreground': selected()
                    ? mobileColor('accent-foreground')
                    : mobileColor('muted-foreground'),
                }}
              >
                <Button
                  variant='ghost'
                  size='md'
                  role='tab'
                  selected={selected()}
                  accessibilityLabel={item().label}
                  accessibilityState={{ selected: selected() }}
                  testID={item().testID ?? props.itemTestID?.(item().value)}
                  onPress={() => {
                    if (selected()) return;
                    mobileHapticSelection();
                    props.onChange(item().value);
                  }}
                  class='flex-1'
                  hitSlop={Math.max(0, (mobileNumber('mobile-touch-target') - 40) / 2)}
                  style={{
                    height: 40,
                    paddingHorizontal: 0,
                    paddingVertical: 0,
                    gap: 0,
                    position: 'relative',
                    borderRadius: MOBILE_PILL,
                    backgroundColor: 'transparent',
                  }}
                >
                  <View
                    class='items-center justify-center'
                    style={{ height: 36, gap: 2, transform: 'translateY(1px)' }}
                  >
                    <Icon
                      icon={item().icon}
                      size={MOBILE_NAV.icon}
                      class={selected() ? 'text-accent-foreground' : 'text-muted-foreground'}
                    />
                    <Text
                      style={{
                        fontSize: 12,
                        lineHeight: 14,
                        fontWeight: selected() ? 700 : 500,
                        color: selected()
                          ? mobileColor('accent-foreground')
                          : mobileColor('muted-foreground'),
                      }}
                    >
                      {item().label}
                    </Text>
                  </View>
                  <View
                    style={{
                      position: 'absolute',
                      alignSelf: 'center',
                      bottom: 1,
                      width: active() ? 16 : 0,
                      height: 2,
                      borderRadius: MOBILE_PILL,
                      backgroundColor: mobileColor('accent'),
                      opacity: active() ? 1 : 0,
                    }}
                  />
                </Button>
              </ThemeScope>
            );
          }}
        </Each>
      </View>
    </View>
  );
}

/**
 * Side navigation for phone landscape: a vertical floating glass capsule so the four tabs
 * never cover page content or primary actions in a 390-high viewport.
 */
export function MobileNavRail(props: {
  items: readonly MobileNavItem[];
  value: string;
  onChange: (value: string) => void;
  accessibilityLabel: string;
  style?: MobileNavStyle;
  testID?: string;
  itemTestID?: (value: string) => string;
}) {
  const navStyle = () => effectiveNavStyle(props.style ?? 'glass');
  const capsuleStyle = (): ViewStyle => {
    if (navStyle() === 'classic') {
      return {
        borderRadius: 32,
        backgroundColor: mobileColor('card'),
        borderWidth: 1,
        borderColor: mobileColor('border'),
        boxShadow: [
          { x: 0, y: 10, blur: 26, spread: -12, color: mobileColor('mobile-card-shadow') },
          { x: 0, y: 1, blur: 2, color: mobileColor('mobile-card-shadow-soft') },
        ],
      };
    }
    return mobileGlassStyle({ radius: 32, interactive: true });
  };
  return (
    <View
      testID={props.testID}
      role='tablist'
      accessibilityLabel={props.accessibilityLabel}
      style={[
        capsuleStyle(),
        {
          width: 64,
          padding: 6,
          gap: 2,
          flexDirection: 'column',
          alignItems: 'center',
        },
      ]}
    >
      <Each of={props.items} key={(item) => item.value}>
        {(item) => {
          const selected = () => item().value === props.value;
          return (
            <ThemeScope
              tokens={{
                'button-ghost-hover': mobileColor('cinema-transparent'),
                'button-ghost-hover-foreground': selected()
                  ? mobileColor('accent-foreground')
                  : mobileColor('muted-foreground'),
              }}
            >
              <Button
                variant='ghost'
                size='md'
                role='tab'
                selected={selected()}
                accessibilityLabel={item().label}
                accessibilityState={{ selected: selected() }}
                testID={item().testID ?? props.itemTestID?.(item().value)}
                onPress={() => {
                  if (selected()) return;
                  mobileHapticSelection();
                  props.onChange(item().value);
                }}
                style={{
                  width: 52,
                  height: 60,
                  paddingHorizontal: 0,
                  paddingVertical: 0,
                  gap: 4,
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 24,
                  backgroundColor: selected() ? mobileColor('accent') : 'transparent',
                }}
              >
                <Icon
                  icon={item().icon}
                  size={MOBILE_NAV.icon}
                  class={selected() ? 'text-accent-foreground' : 'text-muted-foreground'}
                />
                <Text
                  style={{
                    fontSize: 12,
                    lineHeight: 14,
                    fontWeight: selected() ? 700 : 500,
                    color: selected()
                      ? mobileColor('accent-foreground')
                      : mobileColor('muted-foreground'),
                  }}
                >
                  {item().label}
                </Text>
              </Button>
            </ThemeScope>
          );
        }}
      </Each>
    </View>
  );
}

/** The bottom dock reserves its own space so the capsule never covers the page's first viewport. */
export function MobileNavDock(props: {
  children?: import('nsh').JSX.Element;
  testID?: string;
}) {
  return (
    <View
      testID={props.testID}
      style={{
        pointerEvents: 'box-none',
        flexShrink: 0,
        height: mobileNumber('mobile-nav-height') + MOBILE_NAV.bottom + safeFrameInsets().bottom,
        alignItems: 'center',
        justifyContent: 'flex-end',
        paddingLeft: MOBILE_NAV.side,
        paddingRight: MOBILE_NAV.side,
        paddingBottom: MOBILE_NAV.bottom + safeFrameInsets().bottom,
      }}
    >
      {props.children}
    </View>
  );
}
