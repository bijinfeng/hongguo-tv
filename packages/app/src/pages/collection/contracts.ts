import type { JSX } from 'nsh';

import type { Drama } from '../../../../core-client/src/index';

/** The target page contract for a poster collection; interaction state stays with the target. */
export type CollectionProps = {
  active: boolean;
  items: readonly Drama[];
  /** The viewport's identity: a new query or filter is a new viewport, even over the same items. */
  collection: string;
  label: string;
  selected: string;
  itemTestIDPrefix?: string;
  /** Exact card test ID when one collection mixes providers with overlapping native IDs. */
  itemTestID?: (drama: Drama) => string;
  /** Optional short source label drawn on the cover. */
  badge?: (drama: Drama) => string | undefined;
  onNavigate: () => void;
  focusGuard: () => () => boolean;
  caption: (drama: Drama) => string | undefined;
  /** Accessible name when a title alone is ambiguous across sources. */
  accessibilityLabel?: (drama: Drama) => string;
  /** Provider-qualified row identity; target state falls back to the native series ID. */
  identity?: (drama: Drama) => string;
  onOpen: (drama: Drama, restore: () => void) => void;
  onSource?: (restore: () => void) => void;
  onEmptyFocus?: () => void;
  /** Content after the rows that scrolls with them: the paging action is the list's own tail. */
  footer?: () => JSX.Element;
  /** Receives the anchor capture. A page whose scroll owns the gesture calls it when that scroll
   * settles, because a list laid out inside a page never hears its own scroll events. */
  onCapture?: (capture: () => void) => void;
};
