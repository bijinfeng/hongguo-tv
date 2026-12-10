import { Scroll, View, cleanup, type JSX, type ScrollRef } from 'nsh';
import { contentInset } from './poster-grid';
import type { scrollPagination } from '../browse-pagination';

import type { ProductTarget } from '@hongguo/ui';

/** Where a TV page's first line begins under the shell header; one value for every page. */
export const TV_TOP = 16;

/**
 * The scroll body of a content page.
 *
 * Desktop scrolls the page itself, so the heading, filters and paging action travel with the
 * content instead of squeezing a list into the window left below the chrome. The page's `Scroll`
 * is the only scroll owner; a `List` inside uses `viewport="parent"`.
 *
 * TV keeps its bounded frame: a remote moves focus between lanes rather than dragging a page, so
 * the chrome stays put and the lane scrolls on its own.
 *
 * `onScrollSettled` runs when a gesture stops moving the page, from the scroll view's own
 * `onScrollEnd`. Recording a reading position costs one layout read per gesture instead of one
 * per frame; a `List` in a parent viewport cannot hear the view around it, so the page reports it.
 */
export function PageScroll(props: {
  target: ProductTarget;
  testID?: string;
  /**
   * First line's distance from the top, desktop only.
   *
   * The two targets start their content differently: a desktop page begins inside its own window,
   * while a TV page begins under the shell's header, which already carries the safe inset. One
   * `top` served both, so the four pages that pass 24 for desktop also pinned TV at 24 and the
   * other browse pages sat at the 16 default — the same heading height differed by 8 points
   * between pages a remote moves between in one press. TV has one value, so it is not a parameter.
   */
  top?: number;
  bottom?: number;
  gap?: number;
  onScrollSettled?: () => void;
  /** The page viewport's height, for chrome that budgets itself against it. */
  onViewportLayout?: (height: number) => void;
  pagination?: ReturnType<typeof scrollPagination>;
  scrollRef?: (ref: ScrollRef) => void;
  children?: JSX.Element;
}) {
  if (props.target === 'tv')
    return (
      <View
        testID={props.testID}
        class="flex-1"
        style={{ paddingTop: TV_TOP, gap: props.gap ?? 12 }}
      >
        {props.children}
      </View>
    );

  let frame = 0;
  cleanup(() => cancelAnimationFrame(frame));
  const contentLayout = () => ({
    paddingTop: props.top ?? 24,
    paddingBottom: props.bottom ?? 40,
    paddingHorizontal: contentInset(),
    gap: props.gap ?? 12,
  });

  return (
    <Scroll
      ref={(ref) => {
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
