import { fontScale, platform, Scroll, Text, View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { Button } from 'nsh-longbridge';
import {
  BackButton,
  Notice,
  RemoteKeyboard,
  space,
  tvFocusClass,
  tvSpace,
} from '../../../ui/src/index';
import { SearchForm } from '../SearchForm';
import { SearchHistory } from '../pages/search/SearchHistory';
import {
  createSearchPage,
  SearchProviderPicker,
  SearchResultCollection,
  SearchResultColumn,
} from '../pages/Search';
import { PosterCollection } from './PosterCollection';

import type { Store } from '../store';

/** The remote editor shares the store draft; it does not own query or suggestion state. */
function SearchKeyboard(props: { store: Store; firstRef?: (ref: ViewRef) => void }) {
  return (
    <RemoteKeyboard
      testID='search-keyboard'
      columns={fontScale() >= 1.75 ? 5 : 6}
      value={props.store.draft()}
      onInput={(value) => props.store.setSearchDraft(value)}
      onBackspace={() =>
        props.store.setSearchDraft(Array.from(props.store.draft()).slice(0, -1).join(''))}
      onClear={() => props.store.setSearchDraft('')}
      firstRef={props.firstRef}
    />
  );
}

/** TV owns the remote editor, its scroll lane and the independent result lane. */
export function Search(props: { store: Store }) {
  const page = createSearchPage(props.store);
  let keyboardFirst: ViewRef | undefined;
  const results = (
    <SearchResultCollection
      store={props.store}
      page={page}
      resultsTestID='results'
      moreInlineError={false}
      moreCentered={false}
      onFocusedRemoval={platform.os === 'macos' ? page.terminalFocus : undefined}
      collection={(collection) => <PosterCollection {...collection} density='search' />}
    />
  );
  return (
    <View class='flex-1 min-h-0' style={{ gap: tvSpace('page') }}>
      <If when={props.store.searchFromCategory()}>
        <BackButton
          testID='search-back'
          label={props.store.backLabel()}
          target='tv'
          onPress={props.store.back}
        />
      </If>
      <View class='flex-1 min-h-0 flex-row' style={{ gap: 24 }}>
        <View
          class='min-h-0 rounded-xl bg-surface-subtle'
          style={{
            width: fontScale() >= 1.25 ? 332 : 292,
            gap: tvSpace('heading'),
            padding: tvSpace('heading'),
          }}
        >
          <SearchForm
            store={props.store}
            target='tv'
            onArrowDown={() => keyboardFirst?.focus()}
          />
          <SearchProviderPicker store={props.store} target='tv' />
          <Scroll
            class='flex-1 min-h-0'
            testID='search-editor-scroll'
            contentStyle={{ gap: tvSpace('section'), padding: space('xxs') }}
          >
            <SearchKeyboard store={props.store} firstRef={(ref) => (keyboardFirst = ref)} />
            <SearchHistory store={props.store} target='tv' />
          </Scroll>
        </View>
        <SearchResultColumn
          store={props.store}
          page={page}
          collection={results}
          groupCollection={(collection) => <PosterCollection {...collection} density='search' />}
          class='flex-1 min-w-0 min-h-0'
          gap={tvSpace('heading')}
          heading={
            <View
              class='flex-row flex-wrap items-center justify-between'
              style={{ gap: space('xs') }}
            >
              <If when={props.store.query()}>
                <Button
                  testID='clear-query'
                  class={tvFocusClass()}
                  variant='ghost'
                  size='sm'
                  onPress={props.store.clearQuery}
                  accessibilityLabel={t('search.clearQuery')}
                >
                  {t('search.clearQuery')}
                </Button>
              </If>
            </View>
          }
          stale={<Notice message={page.staleMessage()} />}
          pending={
            <Text class='text-base text-muted-foreground'>{t('browse.loadingProgress')}</Text>
          }
          discoveryVariant='outline'
          discoveryTitle={() => t('search.discovery.story')}
          resultsTestID='results'
          moreInlineError={false}
          moreCentered={false}
          onFocusedRemoval={platform.os === 'macos' ? page.terminalFocus : undefined}
        />
      </View>
    </View>
  );
}
