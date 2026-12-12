import { View, type JSX } from 'nsh';

/** Where a TV page's first line begins under the shell header; one value for every page. */
export const TV_TOP = 16;

/**
 * TV's bounded page frame. A remote moves focus between lanes rather than dragging a page, so a
 * page keeps its frame and each lane inside it scrolls on its own.
 *
 * Unlike a Desktop page, a TV page begins under the shell's header, which already carries the
 * safe inset, so the first line's distance from the top is one shared value rather than a
 * parameter each page chooses.
 */
export function PageFrame(props: {
  testID?: string;
  top?: number;
  bottom?: number;
  /** Space at the left and right edges; the shell already insets the page by default. */
  inset?: number;
  gap?: number;
  children?: JSX.Element;
}) {
  return (
    <View
      testID={props.testID}
      class="flex-1"
      style={{
        paddingTop: props.top ?? TV_TOP,
        paddingBottom: props.bottom ?? 0,
        paddingHorizontal: props.inset,
        gap: props.gap ?? 12,
      }}
    >
      {props.children}
    </View>
  );
}
