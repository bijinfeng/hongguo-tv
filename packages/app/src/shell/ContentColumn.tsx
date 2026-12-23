import { type JSX, View, type ViewProps, windowSize } from 'nsh';
import { space, tvSpace } from '../../../ui/src/index';

/** The navigation lane is shared by the shell and every content-width calculation. */
export const desktopSidebarWidth = () => space('3xl') * 3 + space('xl');
/** The rail's own gutter: nav pills, the account entry and the title bar's brand start on it. */
export const desktopSidebarGutter = () => space('md');
export const DESKTOP_CONTENT_MAX = 1660;

/**
 * Desktop content gutter on the spacing scale: `xl` (32) in a narrow window,
 * `2xl` (40) from 1200 and `3xl` (48) from 1500. A viewport fraction never lands
 * on the scale, so every page sat a pixel or two off its own rhythm.
 */
export function contentGutter() {
  const width = windowSize().width;
  if (width >= 1500) return space('3xl');
  if (width >= 1200) return space('2xl');
  return space('xl');
}

/** Desktop content column: 1660 max width, centred by inset, with the shared gutter. */
export function desktopContentFrame(options?: { top?: number; bottom?: number; gap?: number }) {
  // Self-centring collapses virtualized lists on the native hosts, so the column centres by inset.
  const available = windowSize().width - desktopSidebarWidth();
  const inset = Math.max(contentGutter(), (available - DESKTOP_CONTENT_MAX) / 2);
  return {
    width: '100%' as const,
    paddingHorizontal: inset,
    paddingTop: options?.top ?? space('lg'),
    paddingBottom: options?.bottom ?? space('2xl'),
    gap: options?.gap,
  };
}

export type ContentColumnProps = {
  testID?: string;
  children?: JSX.Element;
  top?: number;
  bottom?: number;
  onLayout?: ViewProps['onLayout'];
};

/** Desktop owns the content frame and its page-column spacing. */
export function DesktopContentColumn(props: ContentColumnProps) {
  return (
    <View
      testID={props.testID}
      onLayout={props.onLayout}
      class='w-full'
      style={{
        ...desktopContentFrame({
          top: props.top ?? space('lg'),
          bottom: props.bottom ?? space('3xl'),
        }),
        gap: space('lg'),
      }}
    >
      {props.children}
    </View>
  );
}

/** TV owns the shell inset; the content column only supplies its lane spacing. */
export function TvContentColumn(props: ContentColumnProps) {
  return (
    <View
      testID={props.testID}
      onLayout={props.onLayout}
      class='w-full'
      style={{ paddingBottom: props.bottom ?? tvSpace('section'), gap: tvSpace('section') }}
    >
      {props.children}
    </View>
  );
}
