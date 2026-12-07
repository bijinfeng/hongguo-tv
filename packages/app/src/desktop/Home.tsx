import { Scroll } from 'nsh';
import { UiText } from '@hongguo/ui';
import { ContentColumn } from '../shell/ContentColumn';
import { HomeHero } from '../pages/home/HomeHero';
import { ContinueSection } from '../pages/home/ContinueSection';
import { CatalogSection } from '../pages/home/CatalogSection';
import { browsePagination, scrollPagination } from '../browse-pagination';

import type { Store } from '../store';

/** Desktop home composition owns the page heading and window-sized content column. */
export function Home(props: { store: Store }) {
  const paging = browsePagination(props.store.homeCatalog, () => props.store.activePage('home'));
  const scroll = scrollPagination(paging);
  return (
    <Scroll
      testID="home-scroll"
      class="flex-1 min-h-0"
      contentStyle={{ flexDirection: 'column' }}
      onScroll={scroll.onScroll}
      onScrollEnd={scroll.onScrollEnd}
      onLayout={({ bounds }) => scroll.onViewportLayout(bounds.size.height)}
    >
      <ContentColumn
        store={props.store}
        onLayout={({ bounds }) => scroll.onContentLayout(bounds.size.height)}
      >
        <UiText role="page">发现</UiText>
        <HomeHero store={props.store} />
        <ContinueSection store={props.store} />
        <CatalogSection store={props.store} paging={paging} />
      </ContentColumn>
    </Scroll>
  );
}
