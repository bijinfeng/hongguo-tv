import { cleanup, effect, type JSX, Scroll, type ScrollRef, View } from 'nsh';
import type { scrollPagination } from './browse-pagination';
import { isLandscapePhone } from './layout';

export function PageScroll(props: {
  testID?: string;
  children?: JSX.Element;
  gap?: number;
  resetKey?: string;
  pagination?: ReturnType<typeof scrollPagination>;
  scrollRef?: (ref: ScrollRef) => void;
  onViewportLayout?: (height: number) => void;
  refreshing?: boolean;
  onRefresh?: () => void;
  onScrollSettled?: () => void;
  /** Root tab page in landscape: inset for the floating side rail instead of bottom chrome. */
  rail?: boolean;
  /** Additional bottom clearance for a page-owned overlay action bar. */
  bottomInset?: number;
}) {
  let scroll: ScrollRef | undefined;
  let frame = 0;
  let previous = props.resetKey;
  cleanup(() => cancelAnimationFrame(frame));
  effect(() => {
    const key = props.resetKey;
    if (key === undefined || key === previous) return;
    previous = key;
    cancelAnimationFrame(frame);
    scroll?.scrollTo({ y: 0, animated: false });
  });
  const contentStyle = () => {
    if (isLandscapePhone()) {
      return {
        paddingLeft: props.rail ? 96 : 20,
        paddingRight: 20,
        paddingTop: props.rail ? 14 : 10,
        paddingBottom: props.rail ? 14 + (props.bottomInset ?? 0) : 24,
        gap: props.gap ?? 12,
      };
    }
    return {
      paddingHorizontal: 20,
      paddingTop: 4,
      paddingBottom: 138,
      gap: props.gap ?? 22,
    };
  };
  return (
    <Scroll
      ref={(ref) => {
        scroll = ref;
        props.scrollRef?.(ref);
      }}
      testID={props.testID}
      class='flex-1 min-h-0'
      keyboardDismissMode='on-drag'
      refreshing={props.refreshing}
      onRefresh={props.onRefresh}
      onScroll={props.pagination?.onScroll}
      onLayout={({ bounds }) => {
        props.pagination?.onViewportLayout(bounds.size.height);
        props.onViewportLayout?.(bounds.size.height);
      }}
      onScrollEnd={() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          props.onScrollSettled?.();
          props.pagination?.onScrollEnd();
        });
      }}
      contentStyle={props.pagination ? undefined : contentStyle()}
    >
      <If when={!!props.pagination} else={props.children}>
        <View
          style={contentStyle()}
          onLayout={({ bounds }) => props.pagination?.onContentLayout(bounds.size.height)}
        >
          {props.children}
        </View>
      </If>
    </Scroll>
  );
}
