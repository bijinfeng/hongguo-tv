import { CardControls, PosterCard } from '../../../../ui/src/index';
import { cleanup, computed, effect, type JSX, signal, View, type ViewRef } from 'nsh';
import { createCollectionModel } from './model';
import { dramaTitle } from '../../content-labels';

import type { Drama } from '../../../../core-client/src/index';
import type { CollectionModel, CollectionModelOptions, CollectionRow } from './model';

/** What a page tells its collection, whichever product view draws it. */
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
  /** Provider-qualified row identity; the default keeps existing single-source collections. */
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

type CollectionView = Pick<CollectionModelOptions, 'rowSize' | 'layout' | 'measureTarget'>;

/** A card's geometry is its view's business; its identity, focus and press behavior are not. */
export type CardGeometry = {
  width: number;
  density?: 'regular' | 'compact';
  /** What a bounded frame allows a cover; a page scroll never caps one. */
  availableHeight?: number;
};

/** One mounted grid: the shared collection model, driven by the view that owns it. */
export function createCollectionState(page: CollectionProps, view: CollectionView) {
  // A derived item getter can produce a new array each time it runs. Pin one snapshot per
  // change so the rows and in-flight reads refer to the same immutable data.
  const items = computed(() => page.items);
  const model = createCollectionModel({
    ...view,
    items,
    identity: page.identity,
    collection: () => page.collection,
    active: () => page.active,
    focusGuard: () => page.focusGuard(),
    onOpen: (drama, restore) => page.onOpen(drama, restore),
    onSource: (restore) => page.onSource?.(restore),
    onEmptyFocus: () => page.onEmptyFocus?.(),
  });
  effect(() => {
    page.onCapture?.(model.capture);
  });
  effect(() => {
    if (model.activation()) model.returnToAnchor();
  });
  cleanup(() => model.dispose());
  return model;
}

/**
 * A different collection owns a fresh viewport. Its anchor, a queued recovery and every reading
 * still in flight end with the old one, so the next collection starts at its first item even
 * when it shows the same items.
 */
export function CollectionViewport(props: { collection: string; children: JSX.Element }) {
  return (
    <Each of={[props.collection]} key={(identity) => identity}>
      {() => props.children}
    </Each>
  );
}

/**
 * One recycled row: stable slots in the page's card group, each a card bound to the collection.
 * A view supplies the member gap and its card's geometry, and nothing about behavior.
 */
export function CollectionRow(props: {
  page: CollectionProps;
  state: CollectionModel;
  row: () => CollectionRow;
  /** Member spacing in host units; the control's own gap when omitted. */
  gap?: number;
  card: () => CardGeometry;
  onCardFocus?: (remaining: number, restore: () => void) => void;
}) {
  return (
    <CardControls
      onNavigate={props.page.onNavigate}
      label={props.page.label}
      class='w-full'
      gap={props.gap}
    >
      <Each of={Array.from({ length: props.state.rowSize() }, (_, slot) => slot)}>
        {(slot) => (
          <View class='flex-1'>
            <If when={props.row().items[slot()]}>
              {(drama) => (
                <CollectionCard
                  page={props.page}
                  state={props.state}
                  drama={drama}
                  geometry={props.card}
                  onCardFocus={props.onCardFocus}
                />
              )}
            </If>
          </View>
        )}
      </Each>
    </CardControls>
  );
}

function CollectionCard(props: {
  page: CollectionProps;
  state: CollectionModel;
  drama: () => Drama;
  geometry: () => CardGeometry;
  onCardFocus?: (remaining: number, restore: () => void) => void;
}) {
  const node = signal<ViewRef | undefined>(undefined);
  const id = () => props.drama().series_id;
  const identity = () => props.page.identity?.(props.drama()) ?? id();
  // Mount and reuse go through the same binding, so either can wake a waiting recovery.
  effect(() => {
    const key = identity();
    const ref = node();
    if (!ref) return;
    props.state.bind(key, ref);
    cleanup(() => props.state.release(key, ref));
  });
  return (
    <PosterCard
      density={props.geometry().density}
      buttonRef={node.set}
      testID={props.page.itemTestID?.(props.drama())
        ?? `${props.page.itemTestIDPrefix ?? 'drama'}-${id()}`}
      badge={props.page.badge?.(props.drama())}
      width={props.geometry().width}
      availableHeight={props.geometry().availableHeight}
      title={dramaTitle(props.drama().title)}
      accessibilityLabel={props.page.accessibilityLabel?.(props.drama())}
      cover={props.drama().cover_fallback || props.drama().cover}
      caption={props.page.caption(props.drama())}
      selected={props.page.selected === identity()}
      onFocus={() => {
        const source = props.state.focus(id());
        if (source) props.onCardFocus?.(source.remaining, source.restore);
      }}
      onPress={() => props.state.open(props.drama())}
    />
  );
}
