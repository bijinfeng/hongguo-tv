import { Scroll, View, cleanup, effect, type JSX, type ScrollRef } from 'nsh';
import { contentInset } from '../shell/poster-grid';

import type { scrollPagination } from '../browse-pagination';

/**
 * The scroll body of a Desktop content page.
 *
 * Desktop scrolls the page itself, so the heading, filters and paging action travel with the
 * content instead of squeezing a list into the window left below the chrome. The page's `Scroll`
 * is the only scroll owner; a `List` inside uses `viewport="parent"`.
 *
 * `onScrollSettled` runs when a gesture stops moving the page, from the scroll view's own
 * `onScrollEnd`. Recording a reading position costs one layout read per gesture instead of one
 * per frame; a `List` in a parent viewport cannot hear the view around it, so the page reports it.
 *
 * `resetKey` names what the page is reading. A grid laid out in the page keeps no scroll of its
 * own, so when a new query or filter begins, the page is what returns to its top.
 */
export function PageScroll(props: {
  testID?: string;
  /** First line's distance from the top: a desktop page begins inside its own window. */
  top?: number;
  bottom?: number;
  gap?: number;
  /** Changing it returns the page to its top, where the next reading begins. */
  resetKey?: string;
  onScrollSettled?: () => void;
  /** The page viewport's height, for chrome that budgets itself against it. */
  onViewportLayout?: (height: number) => void;
  pagination?: ReturnType<typeof scrollPagination>;
  scrollRef?: (ref: ScrollRef) => void;
  children?: JSX.Element;
}) {
  let frame = 0;
  let scroll: ScrollRef | undefined;
  let previous = props.resetKey;
  cleanup(() => cancelAnimationFrame(frame));
  effect(() => {
    const key = props.resetKey;
    if (key === undefined || key === previous) return;
    previous = key;
    // A settled-scroll callback from the old query must not capture or page the new grid.
    cancelAnimationFrame(frame);
    scroll?.scrollTo({ y: 0, animated: false });
  });
  const contentLayout = () => ({
    paddingTop: props.top ?? 24,
    paddingBottom: props.bottom ?? 40,
    paddingHorizontal: contentInset(),
    gap: props.gap ?? 12,
  });

  return (
    <Scroll
      ref={(ref) => {
        scroll = ref;
        props.scrollRef?.(ref);
      }}
      testID={props.testID}
      class="flex-1 min-h-0"
      onScroll={props.pagination?.onScroll}
      onLayout={({ bounds }) => {
        props.pagination?.onViewportLayout(bounds.size.height);
        props.onViewportLayout?.(bounds.size.height);
      }}
      // Read the resting position after the last frame is laid out, so the measurement sees the
      // page where the reader left it.
      onScrollEnd={() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          props.onScrollSettled?.();
          props.pagination?.onScrollEnd();
        });
      }}
      contentStyle={props.pagination ? undefined : contentLayout()}
    >
      <If when={!!props.pagination} else={props.children}>
        <View
          style={contentLayout()}
          onLayout={({ bounds }) => props.pagination?.onContentLayout(bounds.size.height)}
        >
          {props.children}
        </View>
      </If>
    </Scroll>
  );
}
