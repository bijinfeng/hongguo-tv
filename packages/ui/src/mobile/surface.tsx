import { Sheet, SheetContent, ThemeScope } from 'nsh-ui';
import { type JSX, Scroll, View, type ViewStyle, windowSize } from 'nsh';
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
  const maxContentHeight = () => {
    const size = windowSize();
    const total = landscape() ? size.height - 20 : size.height * 0.72;
    const chrome = props.footer
      ? (landscape() ? 140 : 148)
      : (landscape() ? 96 : 102);
    return Math.max(150, total - chrome);
  };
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
        style={[
          mobileGlassStyle({ radius: MOBILE_RADIUS.sheet, tone: props.tone }),
          landscape()
            ? {
              left: (windowSize().width - sheetWidth()) / 2,
              bottom: 10,
              width: sheetWidth(),
              paddingLeft: 18,
              paddingRight: 18,
              paddingTop: 6,
              paddingBottom: 14,
              maxHeight: windowSize().height - 20,
            }
            : {
              left: 10,
              right: 10,
              bottom: 10,
              width: 'auto',
              paddingLeft: 18,
              paddingRight: 18,
              paddingTop: 8,
              paddingBottom: 22,
              maxHeight: '72%',
            },
        ]}
        overlayStyle={{ backgroundColor: mobileColor('mobile-scrim') }}
      >
        <If
          when={props.tone === 'cinema'}
          else={<SheetBody {...props} maxContentHeight={maxContentHeight()} />}
        >
          <ThemeScope appearance='dark'>
            <SheetBody {...props} maxContentHeight={maxContentHeight()} />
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
  maxContentHeight?: number;
  children?: JSX.Element;
}) {
  const cinema = () => props.tone === 'cinema';
  return (
    <View testID={props.testID} style={{ gap: 12 }}>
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
      <View class='flex-row items-center' style={{ gap: 8 }}>
        <View class='flex-1 min-w-0 flex-row items-baseline' style={{ gap: 8 }}>
          <If when={!!props.title}>
            <MobileText role='section' tone={cinema() ? 'onMedia' : undefined}>
              {props.title}
            </MobileText>
          </If>
          <If when={!!props.subtitle}>
            <MobileText role='caption' tone={cinema() ? 'onMediaMuted' : 'muted'} lines={1}>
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
            onPress={() => props.onOpenChange(false)}
          />
        </ThemeScope>
      </View>
      <If when={!!props.children}>
        <Scroll
          class='min-h-0'
          style={{ maxHeight: props.maxContentHeight ?? 460 }}
          contentStyle={{ gap: 12, paddingBottom: 2 }}
        >
          {props.children}
        </Scroll>
      </If>
      <If when={!!props.footer}>
        <View style={{ gap: 10 }}>{props.footer}</View>
      </If>
    </View>
  );
}
