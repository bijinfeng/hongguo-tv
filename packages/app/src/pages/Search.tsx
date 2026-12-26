import { type JSX, Text, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Tabs,
  TabsList,
  TabsTrigger,
} from 'nsh-ui';
import {
  Controls,
  Notice,
  ProviderNotice,
  space,
  tvFocusClass,
  UiText,
} from '../../../ui/src/index';
import { SearchX } from 'nsh-icon-lucide';
import { LoadMore } from '../LoadMore';
import { errorMessage } from '../error-messages';
import { resolveText } from '../i18n';
import { type Store } from '../store';
import { createSearchPageModel, type SearchPageModel } from './search/model';
import { dramaTitle } from '../content-labels';
import type { CollectionProps } from './collection/state';
import { dramaIdentity, providerId } from '../content-identity';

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
        <UiText role='section'>{props.title()}</UiText>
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
                  size='sm'
                  onPress={() => {
                    props.store.setSearchDraft(query());
                    props.store.submit();
                  }}
                  accessibilityLabel={query()}
                >
                  {Array.from(query()).slice(0, 18).join('')
                    + (Array.from(query()).length > 18 ? '…' : '')}
                </Button>
              );
            }}
          </Each>
        </Controls>
      </If>
      <If when={props.store.discovery.loading() && !props.store.discoveryData()}>
        <Text class='text-base text-muted-foreground'>{t('search.loading')}</Text>
      </If>
      <If when={props.store.discovery.error()}>
        <Notice error message={t('search.discovery.error')} retry={props.store.discovery.refetch} />
      </If>
      <If
        when={props.store.discovery.state() === 'ready'
          && !props.page.discoveries().length
          && !props.page.suggestions().length}
      >
        <Text class='text-muted-foreground'>{t('search.discovery.empty')}</Text>
      </If>
    </>
  );
}

/** Source tabs replace the old dropdown: single grid per scope, absent for a single source. */
export function SearchSourceTabs(props: { store: Store; target: 'desktop' | 'tv' | 'mobile' }) {
  const options = () => props.store.searchProviderOptions();
  return (
    <If when={options().length > 2}>
      <If
        when={props.target === 'tv'}
        else={
          <Tabs
            value={props.store.searchScope()}
            onChange={({ value }) => props.store.setSearchScope(value)}
            testID='search-provider'
          >
            <TabsList
              variant='default'
              size='sm'
              accessibilityLabel={t('search.source')}
            >
              <Each of={options()} key={(item) => item.value}>
                {(item) => (
                  <TabsTrigger
                    value={item().value}
                    testID={`search-provider-${item().value}`}
                  >
                    {item().title}
                  </TabsTrigger>
                )}
              </Each>
            </TabsList>
          </Tabs>
        }
      >
        {/*
          Official Tabs keeps keyboard focus inside an internal roving list; Android TV D-pad
          navigation only visits Buttons, so the TV lane uses the same Button focus language.
        */}
        <View
          testID='search-provider'
          role='tablist'
          accessibilityLabel={t('search.source')}
          class='flex-row items-center'
          style={{ gap: space('xl') }}
        >
          <Each of={options()} key={(item) => item.value}>
            {(item) => {
              const selected = () => props.store.searchScope() === item().value;
              return (
                <Button
                  variant='ghost'
                  size='md'
                  role='tab'
                  testID={`search-provider-${item().value}`}
                  accessibilityLabel={item().title}
                  accessibilityState={{ selected: selected() }}
                  labelClass={selected() ? 'text-foreground' : 'text-muted-foreground'}
                  class={`relative ${tvFocusClass('chip')}`}
                  onPress={() => props.store.setSearchScope(item().value)}
                >
                  {item().title}
                  <If when={selected()}>
                    <View
                      class='absolute bg-foreground group-focus/tv-focus:opacity-0'
                      style={{ left: space('sm'), right: space('sm'), bottom: 0, height: 2 }}
                    />
                  </If>
                </Button>
              );
            }}
          </Each>
        </View>
      </If>
    </If>
  );
}

/** Compact per-source status above the one grid; failed sources stay independently recoverable. */
function SearchGroupStatuses(props: { store: Store }) {
  const groups = () => props.store.searchGroups();
  return (
    <If
      when={groups().some((group) =>
        group.loading || group.state === 'failed' || group.state === 'unsupported'
      )}
    >
      <View class='w-full' style={{ gap: space('sm') }}>
        <Each of={groups()} key={(group) => group.providerId}>
          {(current) => {
            const group = () => current();
            const failed = () => group().state === 'failed' || group().state === 'unsupported';
            return (
              <>
                <If when={group().loading}>
                  <Text class='text-base text-muted-foreground'>
                    {t('search.groupLoading', { provider: group().displayName })}
                  </Text>
                </If>
                <If when={!group().loading && failed()}>
                  <ProviderNotice
                    error={group().state === 'failed'}
                    name={group().displayName}
                    message={group().state === 'unsupported'
                      ? t('search.unsupported')
                      : group().error || t('search.groupFailed')}
                    retry={group().state === 'failed' && group().retryable
                      ? () => props.store.retrySearchGroup(group().providerId)
                      : undefined}
                    retryLabel={t('search.retrySource')}
                    testID={`search-source-error-${group().providerId}`}
                  />
                </If>
              </>
            );
          }}
        </Each>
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
  class?: string;
  gap: number;
  heading?: JSX.Element;
  history?: JSX.Element;
  stale?: JSX.Element;
  pending: JSX.Element;
  discoveryVariant: 'secondary' | 'outline';
  discoveryTitle: () => string;
  discoveryClass?: string;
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
      <If when={props.store.allSearchProvidersFailed() && props.store.searchScope() === 'all'}>
        <Notice error message={t('search.allFailed')} retry={props.store.results.refetch} />
      </If>
      <If when={!!props.store.searchScopeNotice()}>
        <Notice message={props.store.searchScopeNotice()} testID='search-provider-notice' />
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
      <If when={props.store.query()}>
        <SearchGroupStatuses store={props.store} />
      </If>
      <If
        when={props.store.query() && props.store.results.state() === 'ready'
          && !items().length && !props.store.allSearchProvidersFailed()
          && !props.store.results.error()}
      >
        <Empty testID='search-empty'>
          <EmptyHeader>
            <EmptyMedia variant='icon'>
              <Icon icon={SearchX} />
            </EmptyMedia>
            <EmptyTitle>{t('search.emptyTitle')}</EmptyTitle>
            <EmptyDescription>{t('search.emptyDescription')}</EmptyDescription>
          </EmptyHeader>
        </Empty>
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
  const grouped = () => props.store.searchGrouped();
  const scope = () => props.store.searchScope();
  const label = () =>
    props.store.query()
      ? scope() === 'all'
        ? t('search.resultsLabel')
        : t('search.groupResultsLabel', { provider: props.store.providerName(scope()) })
      : props.page.discoveryTitle();
  return (
    <Collection
      onEmptyFocus={props.store.focusSearchInput}
      onNavigate={props.store.noteFocusIntent}
      focusGuard={props.store.focusGuard}
      active={props.store.activePage('search')}
      testID={props.resultsTestID}
      onCapture={props.page.setCaptureGrid}
      collection={`${props.store.query() || 'discovery'}|${props.store.searchScope()}`}
      items={props.page.items()}
      label={label()}
      itemTestID={(drama) =>
        grouped()
          ? `drama-${providerId(drama)}-${drama.series_id}`
          : `drama-${drama.series_id}`}
      badge={(drama) =>
        grouped() && (scope() === 'all' || providerId(drama) !== scope())
          ? props.store.providerName(drama.provider_id)
          : undefined}
      selected={props.store.searchSelection()}
      identity={dramaIdentity}
      accessibilityLabel={grouped()
        ? (drama) =>
          t('search.resultAccessibility', {
            title: dramaTitle(drama.title),
            provider: props.store.providerName(drama.provider_id),
          })
        : undefined}
      caption={(drama) => {
        const comic = !props.store.query()
          && props.page.discoveryFamily(dramaIdentity(drama)) === 'comic';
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
          when={props.store.query() && props.store.catalog()?.has_more
            && !props.store.resultsStale()}
        >
          <LoadMore
            inlineError={props.moreInlineError}
            centered={props.moreCentered}
            label={props.moreLabel}
            testID='search-more'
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
