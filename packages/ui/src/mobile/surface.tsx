import { Sheet, SheetContent, ThemeScope } from 'nsh-ui';
import { effect, type JSX, Scroll, View, type ViewStyle, windowSize } from 'nsh';
import { X } from 'nsh-icon-lucide';
import { MobileIconButton } from './button';
import { MOBILE_RADIUS, mobileColor, mobileGlassStyle } from './foundation';
import { MobileText } from './text';

/** A floating glass surface on a page (only for floating chrome, never content cards). */
export function MobileGlass(props: {
  tone?: 'page' | 'cinema';
  classic?: boolean;
  interactive?: boolean;
  radius?: number;
  style?: ViewStyle;
  class?: string;
  testID?: string;
  children?: JSX.Element;
}) {
  return (
    <View
      testID={props.testID}
      class={props.class}
      style={[
        mobileGlassStyle({
          tone: props.tone,
          classic: props.classic,
          interactive: props.interactive,
          radius: props.radius,
        }),
        props.style,
      ]}
    >
      {props.children}
    </View>
  );
}

/** Cinema glass for the player control layer; always dark, whatever the page appearance. */
export function MobilePlayerGlass(props: {
  radius?: number;
  style?: ViewStyle;
  class?: string;
  testID?: string;
  children?: JSX.Element;
}) {
  return (
    <View
      testID={props.testID}
      class={props.class}
      style={[mobileGlassStyle({ tone: 'cinema', radius: props.radius }), props.style]}
    >
      {props.children}
    </View>
  );
}

/**
 * Bottom glass sheet built on the official Sheet (focus trap, Escape/back/backdrop/swipe
 * dismissal). The floating panel uses the shared glass material with the 30-point sheet
 * radius; the page content underneath stays opaque.
 */
export function MobileSheet(props: {
  open: boolean;
  tone?: 'page' | 'cinema';
  onOpenChange: (open: boolean) => void;
  title?: string;
  subtitle?: string;
  closeLabel: string;
  testID?: string;
  /** Action row pinned below the scrolling content. */
  footer?: JSX.Element;
  children?: JSX.Element;
}) {
  const landscape = () => {
    const size = windowSize();
    return size.width > size.height && size.height < 560;
  };
  const sheetWidth = () => Math.min(680, windowSize().width - 24);
  let previousLandscape = landscape();
  effect(() => {
    const nextLandscape = landscape();
    if (nextLandscape === previousLandscape) return;
    previousLandscape = nextLandscape;
    if (props.open) props.onOpenChange(false);
  });
  return (
    <Sheet
      open={props.open}
      onOpenChange={({ open }) => props.onOpenChange(open)}
      closeOnSwipe
      accessibilityLabel={props.title}
    >
      <SheetContent
        side='bottom'
        showCloseButton={false}
        class={landscape()
          ? 'pb-[calc(env(safe-area-inset-bottom)+14px)]'
          : 'pb-[calc(env(safe-area-inset-bottom)+22px)]'}
        style={[
          mobileGlassStyle({ radius: MOBILE_RADIUS.sheet, tone: props.tone }),
          landscape()
            ? {
              left: (windowSize().width - sheetWidth()) / 2,
              width: sheetWidth(),
              paddingLeft: 18,
              paddingRight: 18,
              paddingTop: 6,
              maxHeight: windowSize().height - 20,
            }
            : {
              left: 10,
              right: 10,
              width: 'auto',
              paddingLeft: 18,
              paddingRight: 18,
              paddingTop: 8,
            },
        ]}
        overlayStyle={{ backgroundColor: mobileColor('mobile-scrim') }}
      >
        <If
          when={props.tone === 'cinema'}
          else={<SheetBody {...props} />}
        >
          <ThemeScope appearance='dark'>
            <SheetBody {...props} />
          </ThemeScope>
        </If>
      </SheetContent>
    </Sheet>
  );
}

/** The common sheet frame: drag handle, title row and the caller's content. */
function SheetBody(props: {
  tone?: 'page' | 'cinema';
  title?: string;
  subtitle?: string;
  closeLabel: string;
  testID?: string;
  onOpenChange: (open: boolean) => void;
  footer?: JSX.Element;
  children?: JSX.Element;
}) {
  const cinema = () => props.tone === 'cinema';
  return (
    <View testID={props.testID} class='min-h-0' style={{ gap: 12, flexShrink: 1 }}>
      <View
        class='self-center'
        style={{
          width: 38,
          height: 4,
          borderRadius: 9999,
          backgroundColor: cinema()
            ? 'rgba(255,255,255,0.28)'
            : mobileColor('border'),
        }}
      />
      <View class='flex-row items-center' style={{ gap: 12, flexShrink: 0 }}>
        <View class='flex-1 min-w-0' style={{ gap: 2 }}>
          <If when={!!props.title}>
            <MobileText role='section' tone={cinema() ? 'onMedia' : undefined}>
              {props.title}
            </MobileText>
          </If>
          <If when={!!props.subtitle}>
            <MobileText role='caption' tone={cinema() ? 'onMediaMuted' : 'muted'} lines={2}>
              {props.subtitle}
            </MobileText>
          </If>
        </View>
        <ThemeScope
          tokens={cinema()
            ? { 'button-ghost-foreground': '#FFFFFF', 'button-ghost-hover-foreground': '#FFFFFF' }
            : {}}
        >
          <MobileIconButton
            icon={X}
            label={props.closeLabel}
            size='sm'
            variant='plain'
            class='shrink-0'
            onPress={() => props.onOpenChange(false)}
          />
        </ThemeScope>
      </View>
      <If when={!!props.children}>
        <Scroll
          class='min-h-0'
          style={{ flexShrink: 1 }}
          contentStyle={{ gap: 12, paddingBottom: 2 }}
        >
          {props.children}
        </Scroll>
      </If>
      <If when={!!props.footer}>
        <View style={{ gap: 10, flexShrink: 0 }}>{props.footer}</View>
      </If>
    </View>
  );
}
