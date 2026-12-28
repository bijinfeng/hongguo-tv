import { Icon } from 'nsh-icon';
import { Button, ThemeScope } from 'nsh-ui';
import { PanResponder, reduceMotion, signal, Text, View, type ViewStyle } from 'nsh';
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
 * The floating bottom navigation capsule from the confirmed V1 design: 58 high, 22 side
 * margins, 28 bottom clearance, at most 388 wide. Tapping switches; dragging horizontally
 * moves the selected droplet and snap-switches on release (with a selection haptic); the
 * chosen style "glass" degrades to "classic" when the host has no backdrop blur (API < 31)
 * or the user picked classic. Pages render with bottom clearance so content scrolls under it.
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

  const dropStyle = (): ViewStyle => {
    const classic = navStyle() === 'classic';
    const offset = MOBILE_NAV.padding + itemWidth() * position();
    const scaleX = dragging() ? 1.06 : 1;
    const scaleY = dragging() ? 1.09 : 1;
    const animate = !dragging() && !reduceMotion();
    return {
      position: 'absolute',
      top: MOBILE_NAV.padding,
      bottom: MOBILE_NAV.padding,
      left: 0,
      width: itemWidth(),
      borderRadius: MOBILE_PILL,
      borderCurve: 'circular',
      backgroundColor: classic ? mobileColor('accent') : mobileColor('mobile-nav-drop'),
      borderWidth: 1,
      borderColor: classic ? mobileColor('accent') : mobileColor('mobile-nav-drop-border'),
      boxShadow: classic
        ? undefined
        : [{
          x: 0,
          y: dragging() ? 4 : 2,
          blur: dragging() ? 12 : 8,
          color: mobileColor('mobile-glass-shadow-soft'),
        }],
      transform: `translateX(${offset}px) scale(${scaleX}, ${scaleY})`,
      transitionProperty: animate ? 'transform, box-shadow' : 'none',
      transitionDuration: animate ? 280 : 0,
      transitionTimingFunction: 'cubic-bezier(0.32, 1.18, 0.5, 1)',
    };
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
        <View style={dropStyle()} />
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
                  class='flex-1'
                  style={{
                    height: 48,
                    paddingHorizontal: 0,
                    paddingVertical: 0,
                    gap: 2,
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: MOBILE_PILL,
                    backgroundColor: 'transparent',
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
                      lineHeight: 15,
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

/** The absolute dock that places the capsule over scrolling content above the safe area. */
export function MobileNavDock(props: {
  children?: import('nsh').JSX.Element;
  testID?: string;
}) {
  return (
    <View
      testID={props.testID}
      style={{
        pointerEvents: 'box-none',
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: 'center',
        paddingLeft: MOBILE_NAV.side,
        paddingRight: MOBILE_NAV.side,
        paddingBottom: `calc(env(safe-area-inset-bottom) + ${MOBILE_NAV.bottom}px)`,
      }}
    >
      {props.children}
    </View>
  );
}
