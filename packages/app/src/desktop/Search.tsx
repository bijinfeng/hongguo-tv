import { t } from 'nsh/i18n';
import { PageScroll } from './PageScroll';
import { PosterCollection } from './PosterCollection';
import { PosterGridSkeleton } from '../shell/PosterGridSkeleton';
import { posterGap } from '../shell/poster-grid';
import { SearchHistory } from '../pages/search/SearchHistory';
import {
  createSearchPage,
  SearchProviderPicker,
  SearchResultCollection,
  SearchResultColumn,
} from '../pages/Search';
import { Button } from 'nsh-longbridge';
import { BackButton, space, UiText } from '../../../ui/src/index';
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
      moreLabel={t('search.more')}
      moreInlineError
      moreCentered
      onFocusedRemoval={platform.os === 'macos' ? page.terminalFocus : undefined}
      collection={(collection) => <PosterCollection {...collection} />}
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
          target='desktop'
          onPress={props.store.back}
        />
      </If>
      <View class='w-full' style={{ gap: 16 }}>
        <SearchResultColumn
          store={props.store}
          page={page}
          collection={results}
          groupCollection={(collection) => <PosterCollection {...collection} />}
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
              <SearchProviderPicker store={props.store} target='desktop' />
            </View>
          }
          history={<SearchHistory store={props.store} target='desktop' />}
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
          resultsTestID='results-grid'
          moreLabel={t('search.more')}
          moreInlineError
          moreCentered
          onFocusedRemoval={platform.os === 'macos' ? page.terminalFocus : undefined}
        />
      </View>
    </PageScroll>
  );
}
