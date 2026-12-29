import { cleanup, computed, effect, type JSX, signal, View, type ViewRef } from 'nsh';
import { CardControls, PosterCard } from '../../../ui/src/desktop';
import {
  createListReader,
  type ListReader,
  type ListReaderOptions,
  type ListReaderRow,
  type ListReaderSource,
} from '../../../ui/src/index';
import { dramaTitle } from '../content-labels';

import type { Drama } from '../../../core-client/src/index';
import type { CollectionProps } from '../pages/collection/contracts';

/** Desktop's target-owned card geometry. */
export type CardGeometry = {
  width: number;
  density?: 'regular' | 'compact';
  /** What a page frame allows a cover; a page scroll does not cap one. */
  availableHeight?: number;
};

type CollectionView = Pick<ListReaderOptions<Drama>, 'rowSize' | 'layout' | 'measureTarget'>;

/** Default identity for a single-source series collection. */
export const defaultSeriesIdentity = (drama: Drama) => drama.series_id;

/** The target's reader, card registrations and source-return bridge for one mounted collection. */
export type CollectionState = ListReader<Drama> & {
  focus: (id: string) => ListReaderSource | undefined;
  open: (drama: Drama) => void;
};

/** One Desktop collection state; viewport and card behavior stay in this target module. */
export function createCollectionState(
  page: CollectionProps,
  view: CollectionView,
): CollectionState {
  const items = computed(() => page.items);
  const identity = (drama: Drama) => page.identity?.(drama) ?? defaultSeriesIdentity(drama);
  const reader = createListReader<Drama>({
    ...view,
    items,
    identity,
    collection: () => page.collection,
    active: () => page.active,
    focusGuard: () => page.focusGuard(),
    onEmptyFocus: () => page.onEmptyFocus?.(),
  });
  effect(() => {
    page.onCapture?.(reader.capture);
  });
  effect(() => {
    if (reader.activation()) reader.returnToAnchor();
  });
  cleanup(() => reader.dispose());
  return {
    ...reader,
    focus: (id) => {
      const source = reader.focus(id);
      if (source) page.onSource?.(source.restore);
      return source;
    },
    open: (drama) => {
      const source = reader.remember(identity(drama));
      if (!source) return;
      page.onSource?.(source.restore);
      page.onOpen(drama, source.restore);
    },
  };
}

/** A different collection owns a fresh viewport, including its anchor and focus recovery. */
export function CollectionViewport(props: { collection: string; children: JSX.Element }) {
  return (
    <Each of={[props.collection]} key={(identity) => identity}>
      {() => props.children}
    </Each>
  );
}

/** One recycled row of desktop poster cards. */
export function CollectionRow(props: {
  page: CollectionProps;
  state: CollectionState;
  row: () => ListReaderRow<Drama>;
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
  state: CollectionState;
  drama: () => Drama;
  geometry: () => CardGeometry;
  onCardFocus?: (remaining: number, restore: () => void) => void;
}) {
  const node = signal<ViewRef | undefined>(undefined);
  const seriesId = () => props.drama().series_id;
  // Focus and pagination use the same semantic identity as rows and selection, including provider
  // qualification when one result collection mixes sources with overlapping native series IDs.
  const identity = () => props.page.identity?.(props.drama()) ?? seriesId();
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
        ?? `${props.page.itemTestIDPrefix ?? 'drama'}-${seriesId()}`}
      badge={props.page.badge?.(props.drama())}
      width={props.geometry().width}
      availableHeight={props.geometry().availableHeight}
      title={dramaTitle(props.drama().title)}
      accessibilityLabel={props.page.accessibilityLabel?.(props.drama())}
      cover={props.drama().cover_fallback || props.drama().cover}
      caption={props.page.caption(props.drama())}
      selected={props.page.selected === identity()}
      onFocus={() => {
        const source = props.state.focus(identity());
        if (source) props.onCardFocus?.(source.remaining, source.restore);
      }}
      onPress={() => props.state.open(props.drama())}
    />
  );
}

export type { CollectionProps } from '../pages/collection/contracts';
