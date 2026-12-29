import { t } from 'nsh/i18n';
import { PageScroll } from './PageScroll';
import { PosterGridSkeleton } from './PosterGridSkeleton';
import { posterGap } from './poster-grid';
import { SearchHistory } from './SearchHistory';
import { createSearchPage } from './search-page';
import { SearchResultCollection, SearchResultColumn, SearchSourceTabs } from './SearchResults';
import { Button } from 'nsh-ui';
import { BackButton, space, UiText } from '../../../ui/src/desktop';
import { platform, Text, View } from 'nsh';

import type { Store } from '../store';

/** Desktop owns the page scroll, pointer heading and compact result controls. */
export function Search(props: { store: Store }) {
  const page = createSearchPage(props.store);
  const results = (
    <SearchResultCollection
      store={props.store}
      page={page}
      resultsTestID='results-grid'
      onFocusedRemoval={platform.os === 'macos' ? page.terminalFocus : undefined}
    />
  );
  return (
    <PageScroll
      testID='results'
      top={space('lg')}
      gap={space('md')}
      onScrollSettled={page.captureGrid}
    >
      <If when={props.store.searchFromCategory()}>
        <BackButton
          testID='search-back'
          label={props.store.backLabel()}
          onPress={props.store.back}
        />
      </If>
      <View class='w-full' style={{ gap: 16 }}>
        <SearchResultColumn
          store={props.store}
          page={page}
          collection={results}
          class='flex-1 min-w-0'
          gap={space('md')}
          heading={
            <View class='w-full' style={{ gap: space('sm') }}>
              <View
                class='flex-row flex-wrap items-center justify-between'
                style={{ gap: space('xs') }}
              >
                <UiText role='page'>{t('nav.search')}</UiText>
                <If when={props.store.query()}>
                  <Button
                    testID='clear-query'
                    variant='ghost'
                    size='sm'
                    onPress={props.store.clearQuery}
                    accessibilityLabel={t('search.clearQuery')}
                  >
                    {t('search.clearQuery')}
                  </Button>
                </If>
              </View>
              <SearchSourceTabs store={props.store} />
            </View>
          }
          history={<SearchHistory store={props.store} />}
          stale={
            <UiText role='meta' tone='muted'>
              {page.staleMessage()}
            </UiText>
          }
          pending={
            <If
              when={page.items().length > 0}
              else={
                <PosterGridSkeleton
                  testID='search-pending'
                  label={t('browse.loading')}
                  rowGap={posterGap()}
                />
              }
            >
              <Text class='text-base text-muted-foreground'>{t('browse.loadingProgress')}</Text>
            </If>
          }
          discoveryVariant='secondary'
          discoveryTitle={page.discoveryTitle}
        />
      </View>
    </PageScroll>
  );
}
