import { Scroll, platform } from 'nsh';
import { safeFrameInsets, space } from '@hongguo/ui';
import { ContentColumn } from '../shell/ContentColumn';
import { HomeHero } from '../pages/home/HomeHero';
import { ContinueSection } from '../pages/home/ContinueSection';
import { CatalogSection } from '../pages/home/CatalogSection';
import { browsePagination } from '../browse-pagination';

import type { Store } from '../store';

/** TV home composition starts at the hero; the header already names the destination. */
export function Home(props: { store: Store }) {
  const outlineClearance = () => (platform.os === 'web' ? space('xs') : 0);
  const paging = browsePagination(props.store.homeCatalog, () => props.store.activePage('home'));
  return (
    <Scroll
      testID="home-scroll"
      class="flex-1 min-h-0"
      scrollbar={{
        mode: 'always',
        vertical: {
          class: 'absolute inset-y-0 right-0 w-2',
          thumbClass: 'rounded-full bg-muted-foreground',
        },
      }}
      contentStyle={{
        flexDirection: 'column',
        paddingLeft: safeFrameInsets().left + outlineClearance(),
        paddingRight: safeFrameInsets().right + outlineClearance(),
        paddingBottom: safeFrameInsets().bottom,
      }}
    >
      <ContentColumn store={props.store} testID="home-content">
        <HomeHero store={props.store} />
        <ContinueSection store={props.store} />
        <CatalogSection store={props.store} paging={paging} />
      </ContentColumn>
    </Scroll>
  );
}
