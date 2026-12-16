import { Text, View, type JSX } from 'nsh';
import { Icon } from 'nsh-icon';
import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from 'nsh-longbridge';
import { Controls, Notice, UiText } from '@hongguo/ui';
import { SearchX } from 'nsh-icon-lucide';
import { LoadMore } from '../LoadMore';
import { errorMessage } from '../error-messages';
import { type Store } from '../store';
import { createSearchPageModel, type SearchPageModel } from './search/model';
import type { CollectionProps } from './collection/state';

export { createSearchPageModel } from './search/model';
export type { SearchPageModel } from './search/model';

/**
 * Query-free discovery controls are shared by both result layouts. The target page supplies only
 * the presentation variant; discovery data and the action that submits a guess remain in Store.
 */
export function SearchDiscovery(props: {
  store: Store;
  page: SearchPageModel;
  variant: 'secondary' | 'outline';
  class?: string;
  title: () => string;
}) {
  return (
    <>
      <If when={props.page.suggestions().length || props.page.discoveries().length}>
        <UiText role="section">{props.title()}</UiText>
      </If>
      <If when={props.page.suggestions().length}>
        <Controls label="搜索建议">
          <Each of={props.page.suggestions()} key={(item) => item.query || item.title}>
            {(item) => {
              const query = () => item().query || item().title;
              return (
                <Button
                  variant={props.variant}
                  class={props.class}
                  testID={`discovery-query-${query()}`}
                  size="sm"
                  onPress={() => {
                    props.store.setSearchDraft(query());
                    props.store.submit();
                  }}
                  accessibilityLabel={query()}
                >
                  {Array.from(query()).slice(0, 18).join('') +
                    (Array.from(query()).length > 18 ? '…' : '')}
                </Button>
              );
            }}
          </Each>
        </Controls>
      </If>
      <If when={props.store.discovery.loading() && !props.store.discoveryData()}>
        <Text class="text-base text-muted-foreground">正在加载…</Text>
      </If>
      <If when={props.store.discovery.error()}>
        <Notice error message="热门内容未能加载" retry={props.store.discovery.refetch} />
      </If>
      <If
        when={
          props.store.discovery.state() === 'ready' &&
          !props.page.discoveries().length &&
          !props.page.suggestions().length
        }
      >
        <Text class="text-muted-foreground">暂时没有推荐内容</Text>
      </If>
    </>
  );
}

/** The result wiring a target collection draws; geometry and scroll ownership stay target-owned. */
export interface SearchResultCollectionProps extends CollectionProps {
  testID: string;
}

/** The shared result column; target pages own its surrounding editor and scroll region. */
export function SearchResultColumn(props: {
  store: Store;
  page: SearchPageModel;
  /** A static element so updates inside the collection never remount its viewport. */
  collection: JSX.Element;
  class?: string;
  gap: number;
  heading?: JSX.Element;
  history?: JSX.Element;
  stale?: JSX.Element;
  pending: JSX.Element;
  discoveryVariant: 'secondary' | 'outline';
  discoveryTitle: () => string;
  discoveryClass?: string;
  resultsTestID: string;
  moreLabel?: string;
  moreInlineError: boolean;
  moreCentered: boolean;
  onFocusedRemoval?: () => void;
}) {
  const items = () => props.page.items();
  return (
    <View class={props.class} style={{ gap: props.gap }}>
      {props.heading}
      {props.history}
      <If when={props.store.query() && props.store.resultsStale() && !props.store.results.error()}>
        {props.stale}
      </If>
      <If when={props.page.pending()}>{props.pending}</If>
      <If when={props.store.query() && errorMessage(props.store.results.error(), '搜索失败')}>
        <Notice
          error
          message={errorMessage(props.store.results.error(), '搜索失败')}
          retry={props.store.results.refetch}
        />
      </If>
      <If when={props.store.query() && props.store.results.state() === 'ready' && !items().length}>
        <Empty testID="search-empty">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Icon icon={SearchX} />
            </EmptyMedia>
            <EmptyTitle>没有找到相关的短剧</EmptyTitle>
            <EmptyDescription>换个关键词试试，或者只搜剧名的一部分。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </If>
      <If when={!props.store.query()}>
        <SearchDiscovery
          store={props.store}
          page={props.page}
          variant={props.discoveryVariant}
          class={props.discoveryClass}
          title={props.discoveryTitle}
        />
      </If>
      {props.collection}
    </View>
  );
}

/** The result wiring a target collection draws; geometry and scroll ownership stay target-owned. */
export function SearchResultCollection(props: {
  store: Store;
  page: SearchPageModel;
  resultsTestID: string;
  moreLabel?: string;
  moreInlineError: boolean;
  moreCentered: boolean;
  onFocusedRemoval?: () => void;
  /** The target's collection view; the element stays mounted while its props update. */
  collection: (props: SearchResultCollectionProps) => JSX.Element;
}) {
  const Collection = props.collection;
  return (
    <Collection
      onEmptyFocus={props.store.focusSearchInput}
      onNavigate={props.store.noteFocusIntent}
      focusGuard={props.store.focusGuard}
      active={props.store.activePage('search')}
      testID={props.resultsTestID}
      onCapture={props.page.setCaptureGrid}
      collection={props.store.query()}
      items={props.page.items()}
      label={props.store.query() ? '搜索结果' : props.page.discoveryTitle()}
      selected={props.store.searchSelection()}
      caption={(drama) =>
        [
          !props.store.query() && props.page.discoveryFamily(drama.series_id) === 'comic'
            ? '漫剧'
            : '',
          drama.episode_count ? `${drama.episode_count} 集` : '',
        ]
          .filter(Boolean)
          .join(' · ') || undefined
      }
      onOpen={(drama, restore) => {
        props.store.selectSearchResult(drama.series_id);
        props.store.open(drama, restore);
      }}
      footer={() => (
        <If
          when={
            props.store.query() && props.store.catalog()?.has_more && !props.store.resultsStale()
          }
        >
          <LoadMore
            inlineError={props.moreInlineError}
            centered={props.moreCentered}
            label={props.moreLabel}
            testID="search-more"
            buttonRef={props.page.setMoreRef}
            onFocus={props.page.rememberMore}
            pending={props.store.loadingMore()}
            // The store requires a ready first page; say so on the control instead of letting a
            // press be swallowed while the answer is replaced.
            disabled={props.store.results.state() !== 'ready'}
            error={props.store.moreError()}
            onLoadMore={props.page.append}
            onRetry={props.page.append}
            onFocusedRemoval={props.onFocusedRemoval}
          />
        </If>
      )}
    />
  );
}

/** Shared page construction for target-owned shells that need the result model without layout. */
export function createSearchPage(store: Store) {
  return createSearchPageModel(store);
}
