import { t } from 'nsh/i18n';
import { Button } from 'nsh-ui';
import {
  CardControl,
  CardControls,
  focusClass,
  PosterCard,
  posterCoverHeight,
  space,
  UiText,
} from '../../ui/src/index';
import {
  cleanup,
  effect,
  lifecycle,
  List,
  type ListRef,
  signal,
  View,
  type ViewRef,
  windowSize,
} from 'nsh';

import type { Drama, SeriesActor, SeriesDetail } from '../../core-client/src/index';
import type { Store } from './store';
import { dramaIdentity, HONGGUO_PROVIDER_ID, validSeriesId } from './content-identity';
import { actorName, dramaTitle } from './content-labels';
import { windowFocused, windowVisible } from './window-visibility';

const dramaKey = (drama: Drama) => JSON.stringify([dramaIdentity(drama), drama.content_type ?? '']);
const actorKey = (actor: SeriesActor, index: number) =>
  JSON.stringify([
    actor.provider_id ?? HONGGUO_PROVIDER_ID,
    actor.actor_id ?? '',
    actor.name,
    index,
  ]);

export type RelatedLayout = { columns: (width: number) => number; gap: number };

interface DetailExtrasProps {
  detail?: SeriesDetail;
  collection: string;
  active: boolean;
  store: Store;
  /** Target view supplies its layout explicitly; the store fallback keeps old callers compatible. */
  layout?: 'desktop' | 'tv';
  relatedLayout?: RelatedLayout;
}

/** Season-scoped metadata; switching a collection disposes its return anchors. */
export function DetailExtras(props: DetailExtrasProps) {
  return (
    <Each of={[props.collection]} key={(collection) => collection}>
      {() => (
        <ExtrasContent
          detail={props.detail}
          collection={props.collection}
          active={props.active}
          store={props.store}
          layout={props.layout}
          relatedLayout={props.relatedLayout}
        />
      )}
    </Each>
  );
}

function ExtrasContent(props: DetailExtrasProps) {
  const collection = props.collection;
  const target = props.layout ?? props.store.target;
  const width = signal(0);
  const relatedColumns = () =>
    props.relatedLayout?.columns(width())
      ?? (target === 'desktop' && windowSize().width <= 800 ? 2 : 4);
  const relatedGap = () => props.relatedLayout?.gap ?? (target === 'tv' ? 12 : 28);
  /** The ring-safe inset a focused card keeps. The TV pane is its own focus surface, so its rows
   * pad both axes; desktop rows span the section like the 相关作品 heading above them, so only the
   * vertical inset stays. */
  const inset = () => (target === 'tv' ? 4 : 8);
  const rowInset = () => (target === 'tv' ? inset() : 0);
  const cardWidth = () =>
    Math.max(
      96,
      (width() - rowInset() * 2 - (relatedColumns() - 1) * relatedGap()) / relatedColumns(),
    );
  const selected = signal('');
  const refs = new Map<string, ViewRef>();
  let related: ListRef | undefined;
  type FocusedWork = { id: string; columns: number; owns: () => boolean };
  let focusedRelated: FocusedWork | undefined;
  let waiting: { kind: 'actor' | 'related'; id: string; owns: () => boolean } | undefined;
  let frame = 0;
  let disposed = false;
  const visible = () =>
    !disposed && props.active && windowVisible(lifecycle()) && props.collection === collection;
  const focusable = () => visible() && windowFocused(lifecycle());
  const actors = () => props.detail?.actors ?? [];
  const works = () => props.detail?.related ?? [];
  const rows = () =>
    Array.from({ length: Math.ceil(works().length / relatedColumns()) }, (_, index) => {
      const items = works().slice(index * relatedColumns(), (index + 1) * relatedColumns());
      return { key: dramaKey(items[0]), items };
    });
  const scrollToRelated = (id: string) => {
    const index = works().findIndex((drama) => dramaKey(drama) === id);
    if (index < 0) return false;
    related?.scrollToIndex({
      index: Math.floor(index / relatedColumns()),
      viewPosition: 0.5,
      animated: false,
    });
    return true;
  };
  const restore = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const intent = waiting;
      if (!intent) return;
      if (!visible() || !intent.owns()) {
        waiting = undefined;
        return;
      }
      if (!focusable()) return;
      const exists = intent.kind === 'actor'
        ? actors().some((actor, index) => actorKey(actor, index) === intent.id)
        : works().some((drama) => dramaKey(drama) === intent.id);
      if (!exists) {
        waiting = undefined;
        return;
      }
      const ref = refs.get(`${intent.kind}:${intent.id}`);
      if (!ref) return;
      waiting = undefined;
      ref.reveal({
        vertical: intent.kind === 'related' ? 'center' : 'nearest',
        horizontal: 'nearest',
        animated: false,
      });
      ref.focus();
    });
  };
  const queueSource = (kind: 'actor' | 'related', id: string, owns: () => boolean) => {
    if (!visible()) return;
    waiting = { kind, id, owns };
    if (kind === 'related' && !scrollToRelated(id)) {
      waiting = undefined;
      return;
    }
    restore();
  };
  const source = (kind: 'actor' | 'related', id: string) => () => {
    queueSource(kind, id, props.store.focusGuard());
  };
  let previousColumns = relatedColumns();
  effect(() => {
    const columns = relatedColumns();
    if (columns === previousColumns) return;
    previousColumns = columns;
    if (!visible()) return;
    const pending = waiting;
    if (pending?.kind === 'related' && pending.owns()) {
      queueSource('related', pending.id, pending.owns);
      return;
    }
    // Native focus belongs to the recycled slot; after regrouping it must follow the work.
    const focused = focusedRelated;
    if (!focused || !focused.owns()) return;
    queueSource('related', focused.id, () => focusedRelated === focused && focused.owns());
  });
  effect(() => {
    if (!visible()) {
      focusedRelated = undefined;
      waiting = undefined;
      cancelAnimationFrame(frame);
    } else if (waiting && focusable()) restore();
  });
  cleanup(() => {
    disposed = true;
    focusedRelated = undefined;
    waiting = undefined;
    cancelAnimationFrame(frame);
    refs.clear();
  });
  return (
    <View testID='detail-extras' class='w-full gap-8'>
      <If when={actors().length}>
        <View testID='detail-actors' class='gap-4'>
          <UiText role='section'>{t('detail.cast')}</UiText>
          <CardControls
            label={t('detail.cast')}
            class={target === 'desktop' ? 'flex-wrap items-center' : 'flex-wrap p-2'}
            gap={target === 'desktop' ? space('xs') : undefined}
            onNavigate={props.store.noteFocusIntent}
          >
            <Each
              of={actors().map((actor, index) => ({ actor, index, key: actorKey(actor, index) }))}
              key={(item) => item.key}
            >
              {(item) => {
                let ref: ViewRef | undefined;
                const id = () => item().key;
                effect(() => {
                  const key = `actor:${id()}`;
                  if (ref) refs.set(key, ref);
                  cleanup(() => {
                    if (refs.get(key) === ref) refs.delete(key);
                  });
                });
                return (
                  <If
                    when={validSeriesId(
                      item().actor.provider_id ?? HONGGUO_PROVIDER_ID,
                      item().actor.actor_id,
                    )}
                    else={
                      <View
                        testID={target === 'tv'
                          ? `focus-region-detail-actor-name-${item().index}`
                          : undefined}
                        focusable={target === 'tv'}
                        role={target === 'tv' ? 'region' : undefined}
                        accessibilityLabel={target === 'tv'
                          ? actorName(item().actor.name)
                          : undefined}
                        class='min-w-0'
                        style={{
                          maxWidth: '100%',
                          padding: target === 'tv' ? 4 : undefined,
                        }}
                        onFocus={() => {
                          if (visible()) props.store.noteFocusIntent();
                        }}
                      >
                        <UiText testID={`detail-actor-name-${item().index}`}>
                          {actorName(item().actor.name)}
                        </UiText>
                      </View>
                    }
                  >
                    <CardControl
                      enabled={() => true}
                      render={(control) => (
                        <Button
                          class={focusClass('row')}
                          variant={target === 'desktop' ? 'secondary' : 'outline'}
                          testID={`detail-actor-${item().actor.actor_id}`}
                          onPress={() => {
                            const actor = item().actor;
                            const actorProvider = actor.provider_id ?? HONGGUO_PROVIDER_ID;
                            if (!visible() || !validSeriesId(actorProvider, actor.actor_id)) return;
                            props.store.noteFocusIntent();
                            props.store.openActor(
                              actor.actor_id,
                              actor.name,
                              source('actor', id()),
                              actorProvider,
                            );
                          }}
                          accessibilityLabel={actorName(item().actor.name)}
                          ref={(controlNode) => {
                            control.ref(controlNode);
                            ((node) => {
                              ref = node;
                              refs.set(`actor:${id()}`, node);
                              if (waiting?.id === id()) restore();
                            })(controlNode);
                          }}
                          onFocus={() => {
                            control.onFocus();
                            (() => {
                              if (visible()) {
                                props.store.noteFocusIntent();
                                props.store.rememberSource(source('actor', id()));
                              }
                            })();
                          }}
                          onBlur={() => {
                            control.onBlur();
                          }}
                        >
                          {actorName(item().actor.name)}
                        </Button>
                      )}
                    />
                  </If>
                );
              }}
            </Each>
          </CardControls>
        </View>
      </If>
      <If when={works().length}>
        <View
          testID='detail-related-section'
          class='w-full gap-4'
          onLayout={({ bounds }) => {
            if (bounds.size.width > 0) width.set(bounds.size.width);
          }}
        >
          <UiText role='section'>{t('detail.related')}</UiText>
          <List
            testID='detail-related'
            ref={(ref) => {
              related = ref;
            }}
            viewport='parent'
            each={rows()}
            keyExtractor={(row) => row.key}
            estimatedItemSize={posterCoverHeight(cardWidth()) + (target === 'tv' ? 50 : 84)}
            class='w-full'
            contentStyle={{
              paddingVertical: inset(),
              paddingHorizontal: rowInset(),
              rowGap: relatedGap(),
            }}
            onViewableItemsChange={() => {
              if (waiting) restore();
            }}
          >
            {(row) => (
              // Recycle complete rows with stable column slots, as PosterCollection does.
              // A card must keep an explicit-width layout parent when a row is rebound.
              <View class='w-full flex-row' style={{ columnGap: relatedGap() }}>
                <Each of={Array.from({ length: relatedColumns() }, (_, index) => index)}>
                  {(slot) => (
                    <View class='shrink-0' style={{ width: cardWidth() }}>
                      <If when={row().items[slot()]}>
                        {(drama) => {
                          let ref: ViewRef | undefined;
                          let focused: FocusedWork | undefined;
                          cleanup(() => {
                            // Row slots are rebuilt before the column effect. Preserve only that
                            // layout migration; its original input guard still decides ownership.
                            if (
                              focusedRelated === focused && focused?.columns === relatedColumns()
                            ) {
                              focusedRelated = undefined;
                            }
                          });
                          effect(() => {
                            const item = drama();
                            if (!item) return;
                            const key = `related:${dramaKey(item)}`;
                            if (ref) refs.set(key, ref);
                            if (waiting?.id === dramaKey(item)) restore();
                            cleanup(() => {
                              if (refs.get(key) === ref) refs.delete(key);
                            });
                          });
                          return (
                            <View
                              class='w-full flex-1'
                              onLayout={() => {
                                const item = drama();
                                if (item && waiting?.id === dramaKey(item)) restore();
                              }}
                            >
                              <PosterCard
                                testID={`drama-${drama().series_id}`}
                                title={dramaTitle(drama().title)}
                                cover={drama().cover_fallback || drama().cover}
                                width={cardWidth()}
                                caption={drama().episode_count
                                  ? t('episode.count', { count: drama().episode_count ?? 0 })
                                  : undefined}
                                selected={selected() === dramaKey(drama())}
                                buttonRef={(node) => {
                                  const item = drama();
                                  if (!item) return;
                                  ref = node;
                                  refs.set(`related:${dramaKey(item)}`, node);
                                  if (waiting?.id === dramaKey(item)) restore();
                                }}
                                onFocus={() => {
                                  const item = drama();
                                  if (
                                    visible()
                                    && item
                                    && validSeriesId(
                                      item.provider_id ?? HONGGUO_PROVIDER_ID,
                                      item.series_id,
                                    )
                                  ) {
                                    props.store.noteFocusIntent();
                                    focused = {
                                      id: dramaKey(item),
                                      columns: relatedColumns(),
                                      owns: props.store.focusGuard(),
                                    };
                                    focusedRelated = focused;
                                    props.store.rememberSource(source('related', dramaKey(item)));
                                  }
                                }}
                                onBlur={() => {
                                  const blurred = focused;
                                  focused = undefined;
                                  if (!blurred || focusedRelated !== blurred) return;
                                  if (target === 'desktop') {
                                    // Native resize can blur a recycled node before windowSize updates.
                                    requestAnimationFrame(() => {
                                      if (
                                        focusedRelated === blurred
                                        && blurred.columns === relatedColumns()
                                      ) {
                                        focusedRelated = undefined;
                                      }
                                    });
                                  } else {
                                    focusedRelated = undefined;
                                  }
                                }}
                                onPress={() => {
                                  const item = drama();
                                  if (
                                    !visible()
                                    || !item
                                    || !validSeriesId(
                                      item.provider_id ?? HONGGUO_PROVIDER_ID,
                                      item.series_id,
                                    )
                                  ) {
                                    return;
                                  }
                                  selected.set(dramaKey(item));
                                  props.store.noteFocusIntent();
                                  if (
                                    focusedRelated === focused && focused?.id === dramaKey(item)
                                  ) {
                                    focused.owns = props.store.focusGuard();
                                  }
                                  props.store.open(item, source('related', dramaKey(item)));
                                }}
                              />
                            </View>
                          );
                        }}
                      </If>
                    </View>
                  )}
                </Each>
              </View>
            )}
          </List>
        </View>
      </If>
    </View>
  );
}
