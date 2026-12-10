import { Text, View, Scroll, cleanup, effect, fontScale, platform, type ViewRef } from 'nsh';
import { Icon } from 'nsh-icon';
import {
  BackButton,
  Button,
  Controls,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Notice,
  UiText,
  space,
  textLineHeight,
  textSize,
  tvFocusClass,
} from '@hongguo/ui';
import { SearchX } from 'nsh-icon-lucide';
import { LoadMore } from '../LoadMore';
import { PageScroll } from '../shell/PageScroll';
import { PosterGridSkeleton } from '../shell/PosterGridSkeleton';
import { posterGap } from '../shell/poster-grid';
import { PosterCollection } from '../PosterCollection';
import { type Store } from '../store';
import { SearchForm, SearchKeyboard } from '../SearchForm';
import { SearchHistory } from './search/SearchHistory';
import { errorMessage } from '../error-messages';

export function Search(props: { store: Store; layout: 'desktop' | 'tv' }) {
  const discoveries = () => {
    const seen = new Set<string>();
    return (props.store.discoveryData()?.boards ?? [])
      .flatMap((board) => board.items)
      .filter((item) => {
        if (!item.series_id || seen.has(item.series_id)) return false;
        seen.add(item.series_id);
        return true;
      });
  };
  const discoveryFamily = (id: string) =>
    (props.store.discoveryData()?.boards ?? []).find((board) =>
      board.items.some((item) => item.series_id === id),
    )?.id;
  const suggestions = () => {
    const seen = new Set(props.store.recent.items());
    return (props.store.discoveryData()?.guesses ?? []).filter((item) => {
      const query = item.query || item.title;
      if (!query || seen.has(query)) return false;
      seen.add(query);
      return true;
    });
  };
  const items = () => (props.store.query() ? (props.store.catalog()?.items ?? []) : discoveries());
  const discoveryTitle = () => {
    if (props.layout === 'tv') return '试试这些故事';
    if (!discoveries().length) return '试试这些';
    const short = discoveries().some((item) => discoveryFamily(item.series_id) === 'short');
    const comic = discoveries().some((item) => discoveryFamily(item.series_id) === 'comic');
    return short && comic ? '热门短剧与漫剧' : comic ? '热门漫剧' : '热门短剧';
  };
  let more: ViewRef | undefined;
  /** The grid's own anchor capture. The desktop page scroll owns the gesture, so this page calls
   * it when that scroll settles; TV keeps the grid's own scroll, which captures itself. */
  let captureGrid: (() => void) | undefined;
  let moreFrame = 0;
  let moreIntent: { query: string; owns: () => boolean } | undefined;
  effect(() => {
    // A pending append takes the button's focus away; once the page lands, the intent set on the
    // press decides whether the reader keeps paging or is done. A newer query or a newer input
    // epoch drops it, so a late page never pulls the reader back.
    if (props.store.loadingMore()) return;
    const intent = moreIntent;
    moreIntent = undefined;
    if (!intent) return;
    cancelAnimationFrame(moreFrame);
    moreFrame = requestAnimationFrame(() => {
      if (
        !props.store.activePage('search') ||
        intent.query !== props.store.query() ||
        !intent.owns()
      )
        return;
      if (props.store.catalog()?.has_more) more?.focus();
      else props.store.focusSearchInput();
    });
  });
  cleanup(() => cancelAnimationFrame(moreFrame));
  // The page opens search, so its main control is the field: a terminal page hands back to it.
  const terminalFocus = () => {
    if (
      props.store.activePage('search') &&
      props.store.results.state() === 'ready' &&
      props.store.catalog()?.has_more === false &&
      !props.store.moreError()
    )
      props.store.focusSearchInput();
  };
  const append = () => {
    moreIntent = { query: props.store.query(), owns: props.store.focusGuard() };
    void props.store.loadMore();
  };
  const tv = props.layout === 'tv';
  const pending = () =>
    props.store.query() && props.store.results.loading() && !props.store.resultsStale();
  const staleMessage = () =>
    props.store.results.loading()
      ? '这些还是上一个关键词的结果，新结果正在加载。'
      : '这些还是上一个关键词的结果。';
  const body = () => (
    <>
      <If when={props.store.searchFromCategory()}>
        <BackButton
          testID="search-back"
          label={props.store.backLabel()}
          target={props.store.target}
          onPress={props.store.back}
        />
      </If>
      {/* Desktop sits inside the page's Scroll, where the row grows with its content; TV keeps the
          bounded pane whose lane scrolls on its own. */}
      <View class={tv ? 'flex-1 min-h-0 flex-row' : 'w-full'} style={{ gap: tv ? 24 : 16 }}>
        <If when={tv}>
          <View
            class="min-h-0 rounded-xl bg-muted/40"
            style={{
              width: fontScale() >= 1.25 ? 332 : 292,
              gap: space('sm'),
              padding: space('xs'),
            }}
          >
            <SearchForm store={props.store} />
            <Scroll
              class="flex-1 min-h-0"
              testID="search-editor-scroll"
              contentStyle={{ gap: space('lg'), padding: space('xxs') }}
            >
              {/* Recent searches first: re-running one is a single press, while the on-screen pad
                  is a fallback for entering new text beside the host's own IME. The pad used to sit
                  above this list, which pushed it off the first screen on every standard text size. */}
              <SearchHistory store={props.store} />
              <SearchKeyboard store={props.store} />
            </Scroll>
          </View>
        </If>
        <View
          class={tv ? 'flex-1 min-w-0 min-h-0' : 'flex-1 min-w-0'}
          style={{ gap: tv ? space('sm') : space('md') }}
        >
          <View
            class="flex-row flex-wrap items-center justify-between"
            style={{ gap: space('xs') }}
          >
            {/* The page opens search, so it says so. Naming it 找剧 made the title and the rail
                read the same word, and the back entry — which resolves to the 找剧 destination this
                page came from — said 返回找剧 while the reader was already looking at a page called
                找剧. TV drops the heading: its header bar lights 找剧 for this destination, and the
                editor column beside the results already opens on a search field, so the page
                announces itself. */}
            <If when={!tv}>
              <UiText role="page">搜索</UiText>
            </If>
            <If when={props.store.query()}>
              <Button
                testID="clear-query"
                class={tv ? tvFocusClass() : undefined}

                variant="ghost"
                size="sm"
                onPress={props.store.clearQuery}
                accessibilityLabel="清除搜索"
              >
                {'清除搜索'}
              </Button>
            </If>
          </View>
          <If when={!tv}>
            <SearchHistory store={props.store} />
          </If>
          {/* A kept result from the previous keyword must say so, and must say which state it is in:
          the failure notice below already carries the error, so this line never claims progress. */}
          <If
            when={props.store.query() && props.store.resultsStale() && !props.store.results.error()}
          >
            <If
              when={tv}
              else={
                <UiText role="meta" tone="muted">
                  {staleMessage()}
                </UiText>
              }
            >
              <Notice message={staleMessage()} />
            </If>
          </If>
          <If when={pending()}>
            <If
              when={tv || items().length > 0}
              else={
                <PosterGridSkeleton testID="search-pending" label="正在找剧" rowGap={posterGap()} />
              }
            >
              <Text class="text-base text-muted-foreground">正在找剧…</Text>
            </If>
          </If>
          <If when={props.store.query() && errorMessage(props.store.results.error(), '搜索失败')}>
            <Notice
              error
              message={errorMessage(props.store.results.error(), '搜索失败')}
              retry={props.store.results.refetch}
            />
          </If>
          <If
            when={props.store.query() && props.store.results.state() === 'ready' && !items().length}
          >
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
            <If when={suggestions().length || discoveries().length}>
              <UiText role="section">{discoveryTitle()}</UiText>
            </If>
            <If when={suggestions().length}>
              <Controls label="搜索建议">
                <Each of={suggestions()} key={(item) => item.query || item.title}>
                  {(item) => (
                    <Button
                      variant={tv ? 'outline' : 'secondary'}
                      testID={`discovery-query-${item().query || item().title}`}

                      size="sm"

                      onPress={() => {
                        props.store.setSearchDraft(item().query || item().title);
                        props.store.submit();
                      }}
                      accessibilityLabel={item().query || item().title}
                    >
                      {Array.from(item().query || item().title)
                        .slice(0, 18)
                        .join('') +
                        (Array.from(item().query || item().title).length > 18 ? '…' : '')}
                    </Button>
                  )}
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
                !discoveries().length &&
                !suggestions().length
              }
            >
              <Text
                class="text-muted-foreground"
                style={{ fontSize: textSize('meta'), lineHeight: textLineHeight('meta') }}
              >
                暂时没有推荐内容
              </Text>
            </If>
          </If>
          <PosterCollection
            onEmptyFocus={props.store.focusSearchInput}
            onNavigate={props.store.noteFocusIntent}
            focusGuard={props.store.focusGuard}
            density="search"
            target={props.layout}
            active={props.store.activePage('search')}
            // The page's Scroll owns `results`; the grid measures itself without it, and two
            // views may not share one name. Desktop lays the grid out in that page scroll.
            // Desktop's page Scroll owns `results`; TV has no page scroll, so the list is the
            // scroll view that name points at. Never both at once.
            testID={tv ? 'results' : 'results-grid'}
            viewport={tv ? 'own' : 'parent'}
            onCapture={(capture) => {
              captureGrid = capture;
            }}
            collection={props.store.query()}
            items={items()}
            label={props.store.query() ? '搜索结果' : discoveryTitle()}
            selected={props.store.searchSelection()}
            caption={(drama) =>
              [
                !props.store.query() && discoveryFamily(drama.series_id) === 'comic' ? '漫剧' : '',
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
              // Paging belongs to the answer on screen: while a new keyword is still loading, the
              // kept page answers the old one, and its cursor would merge old cards into the new
              // answer. The action travels at the grid's tail instead of a fixed band below it.
              <If
                when={
                  props.store.query() &&
                  props.store.catalog()?.has_more &&
                  !props.store.resultsStale()
                }
              >
                <LoadMore
                  inlineError={!tv}
                  centered={!tv}
                  label={tv ? undefined : '查看更多结果'}
                  testID="search-more"
                  buttonRef={(ref) => {
                    more = ref;
                  }}
                  onFocus={() =>
                    props.store.rememberSource(() => {
                      if (props.store.activePage('search')) more?.focus();
                    })
                  }
                  pending={props.store.loadingMore()}
                  // The store requires a ready first page; say so on the control instead of
                  // letting a press be swallowed while the answer is replaced.
                  disabled={props.store.results.state() !== 'ready'}
                  error={props.store.moreError()}
                  onLoadMore={append}
                  onRetry={append}
                  onFocusedRemoval={platform.os === 'macos' ? terminalFocus : undefined}
                />
              </If>
            )}
          />
        </View>
      </View>
    </>
  );
  // Desktop scrolls the whole page, so the heading, the group label and the paging action all
  // travel with the cards (DESIGN.md:373). TV keeps its bounded pane: the remote moves between
  // the editor column and the results, and the results lane scrolls inside its own frame.
  if (tv)
    return (
      <View class="flex-1 min-h-0" style={{ gap: space('md') }}>
        {body()}
      </View>
    );
  return (
    <PageScroll
      target={props.store.target}
      testID="results"
      top={space('lg')}
      gap={space('md')}
      // Only a gesture that stopped costs a layout read, the same way the grid's own scroll does.
      onScrollSettled={() => captureGrid?.()}
    >
      {body()}
    </PageScroll>
  );
}
