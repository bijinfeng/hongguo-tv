import { Text, View, cleanup, effect, type JSX, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from 'nsh-longbridge';
import {
  Controls,
  Notice,
  ProviderChoice,
  ProviderGroupHeader,
  ProviderNotice,
  UiText,
  space,
} from '@hongguo/ui';
import { SearchX } from 'nsh-icon-lucide';
import { LoadMore } from '../LoadMore';
import { errorMessage } from '../error-messages';
import { resolveText } from '../i18n';
import { type Store } from '../store';
import { createSearchPageModel, type SearchPageModel } from './search/model';
import { dramaTitle } from '../content-labels';
import type { CollectionProps } from './collection/state';
import type { SearchProviderGroup } from '../search-catalog';
import { dramaIdentity } from '../content-identity';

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
        <Controls label={t('search.suggestionsLabel')}>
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
        <Text class="text-base text-muted-foreground">{t('search.loading')}</Text>
      </If>
      <If when={props.store.discovery.error()}>
        <Notice error message={t('search.discovery.error')} retry={props.store.discovery.refetch} />
      </If>
      <If
        when={
          props.store.discovery.state() === 'ready' &&
          !props.page.discoveries().length &&
          !props.page.suggestions().length
        }
      >
        <Text class="text-muted-foreground">{t('search.discovery.empty')}</Text>
      </If>
    </>
  );
}

/** The source scope extends the existing search controls; it is absent for a single source. */
export function SearchProviderPicker(props: { store: Store; target?: 'desktop' | 'tv' }) {
  return (
    <If when={props.store.searchProviderOptions().length > 2}>
      <View class="items-start" style={{ gap: space('xxs') }}>
        <UiText role="meta" tone="muted">
          {t('search.source')}
        </UiText>
        <ProviderChoice
          label={t('search.source')}
          target={props.target === 'tv' ? 'tv' : undefined}
          testID="search-provider"
          value={props.store.searchScope()}
          items={props.store.searchProviderOptions()}
          onChange={props.store.setSearchScope}
          onNavigate={props.store.noteFocusIntent}
          onSource={(restore) => props.store.rememberSource(restore)}
        />
      </View>
    </If>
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
  groupCollection: (props: SearchResultCollectionProps) => JSX.Element;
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
  const resultsFailure = () =>
    resolveText(errorMessage(props.store.results.error(), 'errors.operation.search'));
  return (
    <View class={props.class} style={{ gap: props.gap }}>
      {props.heading}
      {props.history}
      <If when={props.store.query() && props.store.resultsStale() && !props.store.results.error()}>
        {props.stale}
      </If>
      <If when={props.page.pending()}>{props.pending}</If>
      <If when={props.store.query() && resultsFailure()}>
        <Notice error message={resultsFailure()} retry={props.store.results.refetch} />
      </If>
      <If when={props.store.allSearchProvidersFailed()}>
        <Notice error message={t('search.allFailed')} retry={props.store.results.refetch} />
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
      <If
        when={props.store.query() && props.store.searchGrouped()}
        else={
          <>
            <If
              when={
                props.store.query() && props.store.results.state() === 'ready' && !items().length
              }
            >
              <Empty testID="search-empty">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Icon icon={SearchX} />
                  </EmptyMedia>
                  <EmptyTitle>{t('search.emptyTitle')}</EmptyTitle>
                  <EmptyDescription>{t('search.emptyDescription')}</EmptyDescription>
                </EmptyHeader>
              </Empty>
            </If>
            {props.collection}
          </>
        }
      >
        <SearchGroupedResults
          store={props.store}
          page={props.page}
          collection={props.groupCollection}
          resultsTestID={props.resultsTestID}
          moreInlineError={props.moreInlineError}
          moreCentered={props.moreCentered}
          onFocusedRemoval={props.onFocusedRemoval}
        />
      </If>
    </View>
  );
}

function SearchGroupFooter(props: {
  store: Store;
  group: () => SearchProviderGroup;
  moreLabel?: string;
  moreInlineError: boolean;
  moreCentered: boolean;
  onFocusedRemoval?: () => void;
  testID: string;
}) {
  let button: ViewRef | undefined;
  let intent = false;
  let frame = 0;
  effect(() => {
    if (props.group().loadingMore) return;
    if (!intent) return;
    intent = false;
    cancelAnimationFrame(frame);
    const owns = props.store.focusGuard();
    frame = requestAnimationFrame(() => {
      if (!owns() || !props.store.activePage('search')) return;
      if (props.group().hasMore || props.group().moreError) button?.focus();
      else props.store.focusSearchInput();
    });
  });
  cleanup(() => cancelAnimationFrame(frame));
  const provider = () => props.group().providerId;
  const append = () => {
    intent = true;
    void props.store.loadSearchGroup(provider());
  };
  const retry = () => {
    intent = true;
    props.store.retrySearchGroup(provider());
  };
  return (
    <If when={props.group().hasMore || !!props.group().moreError}>
      <LoadMore
        inlineError={props.moreInlineError}
        centered={props.moreCentered}
        label={props.moreLabel ?? t('search.moreSources')}
        testID={props.testID}
        buttonRef={(ref) => {
          button = ref;
        }}
        onFocus={() => props.store.rememberSource(() => button?.focus())}
        pending={props.group().loadingMore}
        error={props.group().moreError}
        onLoadMore={append}
        onRetry={retry}
        onFocusedRemoval={props.onFocusedRemoval}
      />
    </If>
  );
}

function SearchGroupCollection(props: {
  store: Store;
  page: SearchPageModel;
  group: () => SearchProviderGroup;
  collection: (props: SearchResultCollectionProps) => JSX.Element;
  resultsTestID: string;
  moreLabel?: string;
  moreInlineError: boolean;
  moreCentered: boolean;
  onFocusedRemoval?: () => void;
}) {
  const Collection = props.collection;
  const name = () => props.group().displayName;
  return (
    <Collection
      onEmptyFocus={props.store.focusSearchInput}
      onNavigate={props.store.noteFocusIntent}
      focusGuard={props.store.focusGuard}
      active={props.store.activePage('search')}
      testID={`${props.resultsTestID}-${props.group().providerId}`}
      onCapture={(capture) => props.page.setProviderCapture(props.group().providerId, capture)}
      collection={`${props.store.query()}|${props.store.searchScope()}|${props.group().providerId}`}
      items={props.group().items}
      label={t('search.groupResultsLabel', { provider: name() })}
      itemTestIDPrefix={`drama-${props.group().providerId}`}
      identity={dramaIdentity}
      accessibilityLabel={(drama) =>
        t('search.resultAccessibility', { title: dramaTitle(drama.title), provider: name() })
      }
      selected={props.store.searchSelection()}
      caption={(drama) =>
        drama.episode_count ? t('search.episodes', { count: drama.episode_count }) : undefined
      }
      onOpen={(drama, restore) => {
        props.store.selectSearchResult(drama);
        props.store.open(drama, restore);
      }}
      footer={() => (
        <SearchGroupFooter
          store={props.store}
          group={props.group}
          moreLabel={props.moreLabel}
          moreInlineError={props.moreInlineError}
          moreCentered={props.moreCentered}
          onFocusedRemoval={props.onFocusedRemoval}
          testID={`${props.resultsTestID}-more-${props.group().providerId}`}
        />
      )}
    />
  );
}

function SearchGroupedResults(props: {
  store: Store;
  page: SearchPageModel;
  collection: (props: SearchResultCollectionProps) => JSX.Element;
  resultsTestID: string;
  moreLabel?: string;
  moreInlineError: boolean;
  moreCentered: boolean;
  onFocusedRemoval?: () => void;
}) {
  return (
    <View class="w-full" style={{ gap: space('lg') }}>
      <Each of={props.store.searchGroups()} key={(group) => group.providerId}>
        {(current) => {
          const group = () => current();
          const failed = () => group().state === 'failed' || group().state === 'unsupported';
          const empty = () => group().state === 'ok' && group().items.length === 0;
          return (
            <View
              testID={`search-source-${group().providerId}`}
              class="w-full"
              style={{ gap: space('sm') }}
            >
              <ProviderGroupHeader
                name={group().displayName}
                detail={
                  group().items.length
                    ? t('search.groupCount', { count: group().items.length })
                    : undefined
                }
              />
              <If when={group().loading}>
                <Text class="text-base text-muted-foreground">
                  {t('search.groupLoading', { provider: group().displayName })}
                </Text>
              </If>
              <If when={!group().loading && failed()}>
                <ProviderNotice
                  error={group().state === 'failed'}
                  name={group().displayName}
                  message={
                    group().state === 'unsupported'
                      ? t('search.unsupported')
                      : group().error || t('search.groupFailed')
                  }
                  retry={
                    group().state === 'failed' && group().retryable
                      ? () => props.store.retrySearchGroup(group().providerId)
                      : undefined
                  }
                  retryLabel={t('search.retrySource')}
                  testID={`search-source-error-${group().providerId}`}
                />
              </If>
              <If when={!group().loading && empty()}>
                <Text class="text-muted-foreground">
                  {t('search.groupEmpty', { provider: group().displayName })}
                </Text>
              </If>
              <If when={group().items.length > 0}>
                <SearchGroupCollection
                  store={props.store}
                  page={props.page}
                  group={group}
                  collection={props.collection}
                  resultsTestID={props.resultsTestID}
                  moreLabel={props.moreLabel}
                  moreInlineError={props.moreInlineError}
                  moreCentered={props.moreCentered}
                  onFocusedRemoval={props.onFocusedRemoval}
                />
              </If>
            </View>
          );
        }}
      </Each>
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
      collection={`${props.store.query() || 'discovery'}|${props.store.searchScope()}|single`}
      items={props.page.items()}
      label={props.store.query() ? t('search.resultsLabel') : props.page.discoveryTitle()}
      selected={props.store.searchSelection()}
      identity={dramaIdentity}
      caption={(drama) => {
        const comic =
          !props.store.query() && props.page.discoveryFamily(dramaIdentity(drama)) === 'comic';
        const count = drama.episode_count ?? 0;
        if (comic && count) return t('search.caption.comicWithEpisodes', { count });
        if (comic) return t('search.caption.comic');
        return count ? t('search.episodes', { count }) : undefined;
      }}
      onOpen={(drama, restore) => {
        props.store.selectSearchResult(drama);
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
