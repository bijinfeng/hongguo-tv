import { cleanup, effect, type JSX, Scroll, type ScrollRef, View } from 'nsh';
import type { scrollPagination } from '../browse-pagination';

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
  const contentStyle = () => ({
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 138,
    gap: props.gap ?? 22,
  });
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
