import { Scroll, signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { ChevronLeft, Search as SearchIcon, Trash2 } from 'nsh-icon-lucide';

import {
  MOBILE_RADIUS,
  mobileCardStyle,
  MobileChip,
  MobileChoiceChips,
  mobileColor,
  MobileEmpty,
  MobileIconButton,
  MobilePosterCard,
  MobileText,
  Notice,
} from '../../../ui/src/mobile';
import { LoadMore } from './LoadMore';
import { errorMessage } from '../error-messages';
import { resolveText } from '../i18n';
import { SearchForm } from './SearchForm';
import { createSearchPage } from './search-page';
import { dramaTitle } from '../content-labels';
import { dramaIdentity, providerId } from '../content-identity';
import {
  suggestionAction,
  suggestionIdentity,
  suggestionMeta,
  suggestionTestID,
} from '../search-suggestions';
import type { Drama } from '../../../core-client/src/index';
import type { Store } from '../store';

function SectionTitle(props: { title: string; meta?: string; action?: import('nsh').JSX.Element }) {
  return (
    <View class='flex-row items-center justify-between' style={{ gap: 8 }}>
      <MobileText role='body' weight='bold'>{props.title}</MobileText>
      <View class='flex-row items-center' style={{ gap: 8 }}>
        <If when={!!props.meta}>
          <MobileText role='caption' tone='muted'>{props.meta}</MobileText>
        </If>
        {props.action}
      </View>
    </View>
  );
}

export function Search(props: { store: Store }) {
  const page = createSearchPage(props.store);
  const gridWidth = signal(0);
  const cardWidth = () => {
    const width = gridWidth();
    return width > 0 ? (width - 12) / 2 : '48%' as const;
  };
  const recent = props.store.recent;
  const suggestions = props.store.suggestions;
  const submitTerm = (term: string) => {
    props.store.setSearchDraft(term);
    props.store.submit();
    props.store.blurSearchInput();
  };
  const hotItems = () => {
    const seen = new Set<string>();
    const titles: string[] = [];
    for (const item of page.discoveries()) {
      const title = dramaTitle(item.title);
      if (!title || seen.has(title)) continue;
      seen.add(title);
      titles.push(title);
      if (titles.length >= 10) break;
    }
    if (titles.length < 5) {
      for (const item of page.suggestions()) {
        const title = item.query || item.title;
        if (!title || seen.has(title)) continue;
        seen.add(title);
        titles.push(title);
        if (titles.length >= 10) break;
      }
    }
    return titles;
  };
  const showSuggestions = () =>
    props.store.draft().trim().length > 0
    && (!props.store.query() || props.store.query() !== props.store.draft().trim());
  const resultsFailure = () =>
    resolveText(errorMessage(props.store.results.error(), 'errors.operation.search'));
  const items = () => page.items();
  const searchItemTestID = (drama: Drama) =>
    props.store.searchGrouped()
      ? `drama-${providerId(drama)}-${drama.series_id}`
      : `drama-${drama.series_id}`;
  return (
    <View testID='results' class='flex-1 min-h-0'>
      <View
        class='flex-row items-center'
        style={{ paddingHorizontal: 14, paddingTop: 8, paddingBottom: 8, gap: 6 }}
      >
        <MobileIconButton
          icon={ChevronLeft}
          label={props.store.backLabel()}
          variant='plain'
          size='sm'
          testID='search-back'
          onPress={props.store.back}
        />
        <View class='flex-1 min-w-0'>
          <SearchForm store={props.store} />
        </View>
      </View>
      <Scroll
        testID='search-scroll'
        class='flex-1 min-h-0'
        contentStyle={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: 128, gap: 22 }}
      >
        <If when={showSuggestions()}>
          <View style={{ gap: 12 }}>
            <SectionTitle title={t('mobile.search.suggestions')} />
            <If when={suggestions.loading() && !suggestions.items().length}>
              <MobileText role='meta' tone='muted'>
                {t('mobile.search.suggestionsLoading')}
              </MobileText>
            </If>
            <If
              when={!suggestions.loading() && !suggestions.error() && !suggestions.items().length}
            >
              <MobileText role='meta' tone='muted'>{t('search.suggestions.empty')}</MobileText>
            </If>
            <If when={suggestions.items().length > 0}>
              <View testID='search-suggestions'>
                <Each of={suggestions.items()} key={suggestionIdentity}>
                  {(item) => (
                    <View
                      testID={suggestionTestID(item())}
                      role='button'
                      accessibilityLabel={item().name}
                      accessibilityDescription={suggestionMeta(item())}
                      onPress={() => {
                        const action = suggestionAction(item());
                        props.store.blurSearchInput();
                        if (action === 'actor' && item().actor_id) {
                          props.store.openActor(
                            item().actor_id!,
                            item().name,
                            undefined,
                            item().provider_id ?? 'hongguo',
                          );
                        } else if (action === 'drama' && item().drama) {
                          props.store.open(item().drama!);
                        } else {
                          submitTerm(item().name);
                        }
                      }}
                      class='flex-row items-center'
                      style={{
                        gap: 10,
                        paddingVertical: 12,
                        borderBottomWidth: 1,
                        borderColor: mobileColor('border'),
                      }}
                    >
                      <Icon icon={SearchIcon} size={17} class='text-muted-foreground' />
                      <View class='flex-1 min-w-0'>
                        <MobileText role='body' weight='medium' lines={1}>
                          {item().name}
                        </MobileText>
                      </View>
                    </View>
                  )}
                </Each>
              </View>
            </If>
          </View>
        </If>
        <If when={!props.store.query() && !showSuggestions()}>
          <If when={recent.items().length > 0}>
            <View style={{ gap: 12 }}>
              <SectionTitle
                title={t('mobile.search.history')}
                action={
                  <MobileIconButton
                    icon={Trash2}
                    label={t('mobile.search.clearHistory')}
                    variant='plain'
                    size='sm'
                    testID='search-history-clear'
                    onPress={() => recent.clear()}
                  />
                }
              />
              <View class='flex-row flex-wrap' style={{ gap: 8 }}>
                <Each of={recent.items()} key={(term) => term}>
                  {(term) => (
                    <MobileChip
                      label={term()}
                      selected={false}
                      testID={`search-history-${term()}`}
                      onPress={() => submitTerm(term())}
                    />
                  )}
                </Each>
              </View>
              <If when={!!recent.error()}>
                <Notice error message={recent.error()} retry={recent.retry} />
              </If>
            </View>
          </If>
          <View style={{ gap: 12 }}>
            <SectionTitle title={t('mobile.search.hot')} meta={t('mobile.search.today')} />
            <If when={props.store.discovery.loading() && !hotItems().length}>
              <View
                testID='search-discovery-pending'
                style={[
                  mobileCardStyle({ radius: MOBILE_RADIUS.cardLarge }),
                  { padding: 20, alignItems: 'center' },
                ]}
              >
                <MobileText role='meta' tone='muted'>{t('search.loading')}</MobileText>
              </View>
            </If>
            <If when={!!props.store.discovery.error()}>
              <Notice
                error
                message={t('search.discovery.error')}
                retry={props.store.discovery.refetch}
              />
            </If>
            <If when={hotItems().length > 0}>
              <View testID='search-hot-list'>
                <Each of={hotItems()} key={(title) => title}>
                  {(title) => {
                    const rank = () => hotItems().indexOf(title()) + 1;
                    return (
                      <View
                        testID={`search-hot-${title()}`}
                        role='button'
                        accessibilityLabel={title()}
                        onPress={() => submitTerm(title())}
                        class='flex-row items-center'
                        style={{
                          gap: 12,
                          paddingVertical: 11,
                          borderBottomWidth: rank() < hotItems().length ? 1 : 0,
                          borderColor: mobileColor('border'),
                        }}
                      >
                        <View style={{ width: 20, alignItems: 'center' }}>
                          <MobileText
                            role='meta'
                            weight='bold'
                            tone={rank() <= 3 ? 'accent' : 'muted'}
                            testID={`search-hot-rank-${rank()}`}
                          >
                            {String(rank())}
                          </MobileText>
                        </View>
                        <View class='flex-1 min-w-0'>
                          <MobileText role='body' weight='medium' lines={1}>{title()}</MobileText>
                        </View>
                        <If when={rank() <= 2}>
                          <View
                            style={{
                              paddingHorizontal: 7,
                              paddingVertical: 2,
                              borderRadius: 6,
                              backgroundColor: mobileColor('accent'),
                            }}
                          >
                            <MobileText role='caption' tone='accent' weight='semibold'>
                              {t('mobile.search.hotTag')}
                            </MobileText>
                          </View>
                        </If>
                      </View>
                    );
                  }}
                </Each>
              </View>
            </If>
            <If
              when={props.store.discovery.state() === 'ready'
                && hotItems().length === 0}
            >
              <MobileText role='meta' tone='muted'>{t('search.discovery.empty')}</MobileText>
            </If>
          </View>
        </If>
        <If when={!!props.store.query() && !showSuggestions()}>
          <View style={{ gap: 12 }}>
            <If when={props.store.searchProviderOptions().length > 2}>
              <MobileChoiceChips
                singleRow
                bleed
                accessibilityLabel={t('search.source')}
                value={props.store.searchScope()}
                options={props.store.searchProviderOptions().map((item) => ({
                  value: item.value,
                  label: item.title,
                  testID: `search-provider-${item.value}`,
                }))}
                onChange={(value) => props.store.setSearchScope(value)}
                testID='search-provider'
              />
            </If>
            <If when={!!props.store.searchScopeNotice()}>
              <Notice message={props.store.searchScopeNotice()} testID='search-provider-notice' />
            </If>
            <SectionTitle
              title={t('mobile.search.results')}
              meta={props.store.results.state() === 'ready' && !props.store.results.loading()
                ? t('mobile.search.resultsCount', { count: items().length })
                : undefined}
            />
            <If when={props.store.resultsStale() && !props.store.results.error()}>
              <MobileText role='meta' tone='muted'>{page.staleMessage()}</MobileText>
            </If>
            <If when={page.pending()}>
              <View
                testID='search-pending'
                class='flex-row'
                style={{ gap: 12 }}
              >
                <Each of={[0, 1]} key={(index) => index}>
                  {() => (
                    <View
                      style={[
                        mobileCardStyle({ radius: MOBILE_RADIUS.cardLarge }),
                        { flex: 1, height: 220 },
                      ]}
                    />
                  )}
                </Each>
              </View>
            </If>
            <If when={!!props.store.query() && !!resultsFailure()}>
              <Notice
                error
                message={resultsFailure()}
                retry={props.store.results.refetch}
              />
            </If>
            <If
              when={props.store.allSearchProvidersFailed() && props.store.searchScope() === 'all'}
            >
              <Notice error message={t('search.allFailed')} retry={props.store.results.refetch} />
            </If>
            <If
              when={props.store.results.state() === 'ready'
                && !items().length
                && !props.store.allSearchProvidersFailed()
                && !props.store.results.error()}
            >
              <MobileEmpty
                icon={SearchIcon}
                title={t('mobile.search.emptyQuery', { query: props.store.query() })}
                description={t('mobile.search.emptyDescription')}
                testID='search-empty'
              />
              <If when={hotItems().length > 0}>
                <View class='flex-row flex-wrap justify-center' style={{ gap: 8 }}>
                  <Each of={hotItems().slice(0, 3)} key={(title) => title}>
                    {(title) => (
                      <MobileChip
                        label={title()}
                        selected={false}
                        testID={`search-empty-suggest-${title()}`}
                        onPress={() => submitTerm(title())}
                      />
                    )}
                  </Each>
                </View>
              </If>
            </If>
            <View
              testID='results-grid'
              class='flex-row flex-wrap'
              style={{ columnGap: 12, rowGap: 18 }}
              onLayout={({ bounds }) => gridWidth.set(bounds.size.width)}
            >
              <Each of={items()} key={(item) => dramaIdentity(item)}>
                {(item) => (
                  <MobilePosterCard
                    density='wide'
                    width={cardWidth()}
                    title={dramaTitle(item().title)}
                    cover={item().cover_fallback || item().cover}
                    caption={item().episode_count
                      ? item().tags?.[0]
                        ? t('mobile.search.captionWithGenre', {
                          count: item().episode_count ?? 0,
                          genre: item().tags![0],
                        })
                        : t('mobile.search.caption', { count: item().episode_count ?? 0 })
                      : item().tags?.[0]}
                    testID={searchItemTestID(item())}
                    onPress={() => {
                      props.store.selectSearchResult(item());
                      props.store.open(item());
                    }}
                  />
                )}
              </Each>
            </View>
            <If
              when={props.store.query() && props.store.catalog()?.has_more
                && !props.store.resultsStale()}
            >
              <LoadMore
                inlineError
                centered
                label={t('search.more')}
                testID='search-more'
                buttonRef={page.setMoreRef}
                onFocus={page.rememberMore}
                pending={props.store.loadingMore()}
                disabled={props.store.results.state() !== 'ready'}
                error={props.store.moreError()}
                onLoadMore={page.append}
                onRetry={page.append}
              />
            </If>
          </View>
        </If>
      </Scroll>
    </View>
  );
}
